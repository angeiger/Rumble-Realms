-- =============================================================================
-- Limits against scripts and second accounts (limits migration, SPEC 14.2):
-- minimum age of a bot match, ranked matches of the same two players per day,
-- open requests to one player, calls per minute. Called as service_role like
-- the Edge Function. Players: P = ...161 "Pia_161", Q = ...162 "Quin_162",
-- R = ...163 "Rosa_163", S = ...164 "Sven_164".
-- =============================================================================

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000161'),
  ('00000000-0000-0000-0000-000000000162'),
  ('00000000-0000-0000-0000-000000000163'),
  ('00000000-0000-0000-0000-000000000164');
update public.profiles set username = 'Pia_161' where id = '00000000-0000-0000-0000-000000000161';
update public.profiles set username = 'Quin_162' where id = '00000000-0000-0000-0000-000000000162';
update public.profiles set username = 'Rosa_163' where id = '00000000-0000-0000-0000-000000000163';
update public.profiles set username = 'Sven_164' where id = '00000000-0000-0000-0000-000000000164';

set role service_role;

-- ---- rr_finish_match: minimum age ------------------------------------------------
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-000000000161';
  q constant uuid := '00000000-0000-0000-0000-000000000162';
  mid uuid;
  r record;
  before text := (select x::text from public.profiles as x where x.id = p);
begin
  select id into mid from public.rr_create_match(p, 'easy', 'goblin-gustav', 1, 1);
  perform tests.throws_rr(
    format('select * from public.rr_finish_match(%L, %L, ''a_won'', ''[]'', 16, 1, 0, true, 60000)', p, mid),
    'report_too_early', 'a match younger than the minimum age: rr:report_too_early');
  perform tests.throws_rr(
    format('select * from public.rr_finish_match(%L, %L, ''a_won'', ''[]'', 16, 1, 0, true, 60000)', q, mid),
    'match_not_found', 'an outsider learns nothing about the age');
  perform tests.throws_rr(
    format('select * from public.rr_finish_match(%L, %L, ''a_won'', ''[]'', 16, 1, 0, true, -1)', p, mid),
    'bad_request', 'negative age: rr:bad_request');
  perform tests.throws_rr(
    format('select * from public.rr_finish_match(%L, %L, ''a_won'', ''[]'', 16, 1, 0, true, null)', p, mid),
    'bad_request', 'NULL age: rr:bad_request');
  perform tests.ok((select result = 'pending' and finished_at is null from public.matches where id = mid)
                   and not exists (select from public.packs where match_id = mid)
                   and (select x::text from public.profiles as x where x.id = p) = before,
                   'a report that comes too early changes nothing');

  update public.matches set created_at = clock_timestamp() - interval '59 seconds' where id = mid;
  perform tests.throws_rr(
    format('select * from public.rr_finish_match(%L, %L, ''a_won'', ''[]'', 16, 1, 0, true, 60000)', p, mid),
    'report_too_early', 'still one second too early');
  update public.matches set created_at = clock_timestamp() - interval '60 seconds' where id = mid;
  select * into r from public.rr_finish_match(p, mid, 'a_won', '[]', 16, 1, 0, true, 60000);
  perform tests.ok(r.elo = 1016 and r.pack_id is not null, 'the same report is accepted when the match is old enough');
  perform tests.throws_rr(
    format('select * from public.rr_finish_match(%L, %L, ''a_won'', ''[]'', 16, 1, 0, true, 60000)', p, mid),
    'match_not_pending', 'and only once');

  -- The Edge Function of before this migration does not send the age.
  select id into mid from public.rr_create_match(p, 'easy', 'goblin-gustav', 1, 1);
  select * into r from public.rr_finish_match(
    p_user => p, p_match => mid, p_result => 'b_won', p_picks => '[]', p_elo_delta => -16, p_arena => 1,
    p_gold => 10, p_with_pack => false);
  perform tests.eq(r.elo, 1000, 'without the new parameter everything is as before');
end;
$$;

-- ---- rr_finish_online: matches of the same two players per day --------------------
create function pg_temp.play(a uuid, b uuid, pair_limit integer, kind text default 'ranked') returns jsonb
language plpgsql as $$
declare
  mid uuid := public.rr_new_online_match(kind, a, b, '{}', '{}', 1, 5, 25000);
begin
  if kind = 'friendly' then
    return public.rr_finish_online(a, mid, 0, '[]', 'a_won', array[0, 0], null, null, null, null, pair_limit);
  end if;
  return public.rr_finish_online(a, mid, 0, '[]', 'a_won', array[0, 0], array[20, -20], array[3, 1],
                                 array[0, 10], array[true, false], pair_limit);
end;
$$;

do $$
declare
  p constant uuid := '00000000-0000-0000-0000-000000000161';
  q constant uuid := '00000000-0000-0000-0000-000000000162';
  r constant uuid := '00000000-0000-0000-0000-000000000163';
  mid uuid;
  m jsonb;
  old_p public.profiles;
  old_q public.profiles;
  packs bigint;
begin
  -- None of these count for the pair P and Q on this day.
  perform pg_temp.play(p, q, 2, 'friendly');
  mid := public.rr_new_online_match('ranked', p, q, '{}', '{}', 1, 5, 25000);
  perform public.rr_finish_online(p, mid, 0, '[]', 'abandoned', array[0, 0], null, null, null, null, 2);
  perform pg_temp.play(p, r, 2);
  perform pg_temp.play(p, r, 2);
  m := pg_temp.play(p, q, 2);
  update public.matches
     set finished_at = date_trunc('day', clock_timestamp(), 'UTC') - interval '1 millisecond'
   where id = (m ->> 'id')::uuid;

  -- Two matches count, whoever is player A.
  m := pg_temp.play(p, q, 2);
  perform tests.eq(m -> 'bookings' -> 0 -> 'pairLimit', 'false'::jsonb, 'first match of the pair today: normal');
  update public.matches set finished_at = date_trunc('day', clock_timestamp(), 'UTC') where id = (m ->> 'id')::uuid;
  m := pg_temp.play(q, p, 2);
  perform tests.ok(m -> 'bookings' -> 0 ->> 'packId' is not null and m -> 'bookings' -> 1 -> 'pairLimit' = 'false',
                   'second match: normal');

  select * into old_p from public.profiles where id = p;
  select * into old_q from public.profiles where id = q;
  packs := (select count(*) from public.packs);
  update public.profiles set highest_arena = 1 where id = p;
  m := pg_temp.play(p, q, 2);
  perform tests.eq(m -> 'bookings',
                   '[{"eloDelta": 0, "gold": 0, "arenaUnlocked": false, "packId": null, "pairLimit": true},
                     {"eloDelta": 0, "gold": 10, "arenaUnlocked": false, "packId": null, "pairLimit": true}]'::jsonb,
                   'third match: no Elo, no arena, no pack; gold as usual');
  perform tests.ok(m ->> 'result' = 'a_won', 'the result itself stays');
  perform tests.ok((select elo = old_p.elo and gold = old_p.gold and games_played = old_p.games_played + 1
                       and highest_arena = 1 from public.profiles where id = p),
                   'the winner: only one more game');
  perform tests.ok((select elo = old_q.elo and gold = old_q.gold + 10 and games_played = old_q.games_played + 1
                      from public.profiles where id = q),
                   'the loser: one more game and the consolation gold');
  perform tests.eq((select count(*) from public.packs), packs, 'no pack was created');
  perform tests.ok((select elo_delta_a = 0 and elo_delta_b = 0 from public.matches where id = (m ->> 'id')::uuid),
                   'the match stores no Elo change');

  -- Without a limit (Edge Function of before this migration) and against others: normal.
  mid := public.rr_new_online_match('ranked', p, q, '{}', '{}', 1, 5, 25000);
  m := public.rr_finish_online(p, mid, 0, '[]', 'draw', array[0, 0], array[1, -1], array[1, 1], array[0, 0], array[false, false]);
  perform tests.ok(m -> 'bookings' -> 0 -> 'eloDelta' = '1' and m -> 'bookings' -> 0 -> 'pairLimit' = 'false',
                   'without the new parameter there is no limit');
  m := pg_temp.play(q, r, 2);
  perform tests.eq(m -> 'bookings' -> 0 -> 'pairLimit', 'false'::jsonb, 'another opponent: normal');

  mid := public.rr_new_online_match('ranked', p, q, '{}', '{}', 1, 5, 25000);
  perform tests.throws_rr(
    format('select public.rr_finish_online(%L, %L, 0, ''[]'', ''draw'', array[0,0], array[0,0], array[1,1], array[0,0], array[false,false], -1)', p, mid),
    'bad_request', 'negative limit: rr:bad_request');
end;
$$;

-- ---- rr_friend_request: received requests do not use up the own limit --------------
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-000000000161';
  q constant uuid := '00000000-0000-0000-0000-000000000162';
  r constant uuid := '00000000-0000-0000-0000-000000000163';
  s constant uuid := '00000000-0000-0000-0000-000000000164';
  x record;
begin
  perform public.rr_friend_request(q, 'Pia_161', 2);
  perform public.rr_friend_request(r, 'Pia_161', 2);
  perform tests.throws_rr(format('select * from public.rr_friend_request(%L, ''Pia_161'', 2)', s),
                          'friend_limit', 'P has as many open requests as allowed: rr:friend_limit');
  select * into x from public.rr_friend_request(p, 'Sven_164', 2);
  perform tests.eq(x.status, 'pending', 'P can still send requests');
  select * into x from public.rr_friend_request(p, 'Quin_162', 2);
  perform tests.eq(x.status, 'accepted', 'and accept');
  perform tests.eq((select count(*) from public.friendships where p in (user_id, friend_id)), 3::bigint,
                   'P has a friend, a sent and a received request');
end;
$$;

-- ---- rr_count_call -----------------------------------------------------------------
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-000000000161';
  q constant uuid := '00000000-0000-0000-0000-000000000162';
begin
  -- The test must not run across the end of a minute.
  if extract(second from clock_timestamp()) > 50 then
    perform pg_sleep(61 - extract(second from clock_timestamp()));
  end if;
  perform tests.ok(public.rr_count_call(p, 2) and public.rr_count_call(p, 2), 'calls up to the limit');
  perform tests.ok(not public.rr_count_call(p, 2) and not public.rr_count_call(p, 2), 'more in this minute are refused');
  perform tests.ok(public.rr_count_call(q, 2) and public.rr_count_call('00000000-0000-0000-0000-000000000164', 2),
                   'every account has its own counter');
  perform tests.eq((select calls from public.api_calls where user_id = p), 4, 'refused calls are counted, too');
  update public.api_calls set minute = minute - interval '1 minute' where user_id = p;
  perform tests.ok(public.rr_count_call(p, 1), 'the next minute starts from zero');
  perform tests.eq((select count(*) from public.api_calls where user_id in (p, q)), 2::bigint,
                   'there is never more than one row per account');
  perform tests.ok(public.rr_count_call('00000000-0000-0000-0000-0000000000ff', 0),
                   'an account without a profile is left to the action');
  perform tests.eq((select count(*) from public.api_calls where user_id = '00000000-0000-0000-0000-0000000000ff'),
                   0::bigint, 'and gets no row');
end;
$$;
reset role;

delete from auth.users where id = '00000000-0000-0000-0000-000000000164';
select tests.ok(not exists (select from public.api_calls where user_id = '00000000-0000-0000-0000-000000000164'),
                'a deleted account leaves no counter');

-- ---- Clients -----------------------------------------------------------------------
select tests.authenticate('00000000-0000-0000-0000-000000000161');
set role authenticated;
select tests.throws('select * from public.api_calls', '42501', 'clients cannot read the counters');
select tests.throws('delete from public.api_calls', '42501', 'clients cannot reset their counter');
select tests.throws($$select public.rr_count_call('00000000-0000-0000-0000-000000000162', 0)$$,
                    '42501', 'clients cannot use up the calls of somebody else');
reset role;
select tests.clear_auth();
delete from realtime.messages;
