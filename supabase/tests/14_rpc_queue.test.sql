-- =============================================================================
-- Matchmaking: rr_queue_poll and rr_queue_leave (SPEC 8.2, D-099). Called as
-- service_role like the Edge Function, with the rules window 100, +50 every
-- 5 s, seen within 7 s. Time passes by moving joined_at and seen_at.
-- Players (Elo): W = ...1a1 (1000), X = ...1a2 (1100), Y = ...1a3 (1240),
-- Z = ...1a4 (no name).
-- =============================================================================

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000001a1'),
  ('00000000-0000-0000-0000-0000000001a2'),
  ('00000000-0000-0000-0000-0000000001a3'),
  ('00000000-0000-0000-0000-0000000001a4');
update public.profiles set username = 'Willi_a1', elo = 1000 where id = '00000000-0000-0000-0000-0000000001a1';
update public.profiles set username = 'Xaver_a2', elo = 1100 where id = '00000000-0000-0000-0000-0000000001a2';
update public.profiles set username = 'Yvonne_a3', elo = 1240 where id = '00000000-0000-0000-0000-0000000001a3';

create function tests.poll(who uuid, version integer default 5)
returns table (match_id uuid, waited_ms bigint)
language sql
as $$ select * from public.rr_queue_poll(who, 100, 50, 5000, 7000, 99, version, 25000) $$;

-- The player has been waiting for `waited` and asked last `seen` ago.
create function tests.waits(who uuid, waited interval, seen interval default '0')
returns void
language sql
as $$
  update public.match_queue set joined_at = clock_timestamp() - waited, seen_at = clock_timestamp() - seen
   where user_id = who
$$;
grant execute on function tests.poll(uuid, integer), tests.waits(uuid, interval, interval) to public;

set role service_role;
delete from public.match_queue;

-- ---- Errors -------------------------------------------------------------------------
do $$
declare
  w constant uuid := '00000000-0000-0000-0000-0000000001a1';
  call constant text := 'select * from public.rr_queue_poll(''00000000-0000-0000-0000-0000000001a1'', %s)';
  bot uuid;
begin
  perform tests.throws_rr(format('select * from tests.poll(%L)', gen_random_uuid()), 'not_found', 'unknown player: rr:not_found');
  perform tests.throws_rr($q$select * from tests.poll('00000000-0000-0000-0000-0000000001a4')$q$, 'username_missing',
                          'player without a name: rr:username_missing');
  perform tests.throws_rr(format(call, '-1, 50, 5000, 7000, 99, 5, 25000'), 'bad_request', 'negative window: rr:bad_request');
  perform tests.throws_rr(format(call, '100, null, 5000, 7000, 99, 5, 25000'), 'bad_request', 'no window step: rr:bad_request');
  perform tests.throws_rr(format(call, '100, 50, 0, 7000, 99, 5, 25000'), 'bad_request', 'step time 0: rr:bad_request');
  perform tests.throws_rr(format(call, '100, 50, 5000, -1, 99, 5, 25000'), 'bad_request', 'negative seen time: rr:bad_request');
  perform tests.throws_rr(format(call, '100, 50, 5000, 7000, -1, 5, 25000'), 'bad_request', 'negative seed: rr:bad_request');
  perform tests.throws_rr(format(call, '100, 50, 5000, 7000, 9007199254740992, 5, 25000'), 'bad_request', 'seed above 2^53-1: rr:bad_request');
  perform tests.throws_rr(format(call, '100, 50, 5000, 7000, 99, 0, 25000'), 'bad_request', 'engine version 0: rr:bad_request');
  perform tests.throws_rr(format(call, '100, 50, 5000, 7000, 99, 5, 0'), 'bad_request', 'turn time 0: rr:bad_request');
  bot := (select x.id from public.rr_create_match(w, 'easy', 'goblin-gustav', 1, 5) as x);
  perform tests.throws_rr(format('select * from tests.poll(%L)', w), 'match_pending', 'open bot match: rr:match_pending');
  perform public.rr_finish_match(w, bot, 'abandoned', '[]', 0, 0, 0, false);
  update public.decks set cards = array['archer', 'knight', 'skeleton', 'dragon'] where user_id = w;
  perform tests.throws_rr(format('select * from tests.poll(%L)', w), 'deck_invalid', 'broken deck: rr:deck_invalid');
  update public.decks set cards = array['archer', 'knight', 'skeleton', 'healer'] where user_id = w;
  perform tests.eq((select count(*) from public.match_queue), 0::bigint, 'failed calls enter nobody');
end;
$$;

-- ---- Waiting and leaving --------------------------------------------------------------
do $$
declare
  w constant uuid := '00000000-0000-0000-0000-0000000001a1';
  r record;
begin
  select * into r from tests.poll(w);
  perform tests.ok(r.match_id is null and r.waited_ms = 0, 'alone in the queue: still waiting, 0 ms');
  perform tests.waits(w, '12 seconds', '2 seconds');
  select * into r from tests.poll(w);
  perform tests.ok(r.match_id is null and r.waited_ms between 12000 and 13000, 'the next poll keeps the start of the search');
  perform tests.ok((select seen_at > clock_timestamp() - interval '1 second' from public.match_queue where user_id = w),
                   'and renews the entry');
  perform tests.waits(w, '60 seconds', '8 seconds');
  select * into r from tests.poll(w);
  perform tests.eq(r.waited_ms, 0::bigint, 'whoever was away too long starts again');

  perform tests.eq(public.rr_queue_leave(w), null::uuid, 'leaving the queue without a match');
  perform tests.eq((select count(*) from public.match_queue), 0::bigint, 'the entry is gone');
  perform tests.eq(public.rr_queue_leave(w), null::uuid, 'leaving twice is fine');
  perform tests.throws_rr(format('select public.rr_queue_leave(%L)', gen_random_uuid()), 'not_found', 'unknown player leaves: rr:not_found');
end;
$$;

-- ---- Window, version, presence, order ---------------------------------------------------
do $$
declare
  w constant uuid := '00000000-0000-0000-0000-0000000001a1';
  x constant uuid := '00000000-0000-0000-0000-0000000001a2';
  y constant uuid := '00000000-0000-0000-0000-0000000001a3';
  r record;
  m jsonb;
begin
  -- W 1000 and Y 1240: 240 apart, so 15 s of waiting are needed (100 + 3 * 50).
  perform tests.poll(w);
  perform tests.waits(w, '14 seconds');
  select * into r from tests.poll(y);
  perform tests.ok(r.match_id is null, 'Elo difference 240 after 14 s (window 200): no match');
  perform public.rr_queue_leave(y);

  perform tests.waits(w, '15 seconds', '8 seconds');
  select * into r from tests.poll(y);
  perform tests.ok(r.match_id is null, 'an opponent who has not asked for 8 s is not there any more');
  perform public.rr_queue_leave(y);

  perform tests.waits(w, '15 seconds');
  select * into r from tests.poll(y, 6);
  perform tests.ok(r.match_id is null, 'another engine version: no match');
  perform public.rr_queue_leave(y);

  update public.decks set cards = array['archer', 'knight', 'skeleton', 'dragon'] where user_id = w;
  select * into r from tests.poll(y);
  perform tests.ok(r.match_id is null, 'an opponent with a broken deck is skipped');
  update public.decks set cards = array['archer', 'knight', 'skeleton', 'healer'] where user_id = w;
  perform public.rr_queue_leave(y);

  insert into public.matches (id, player_a, bot_level, bot_profile, seed, engine_version, setup)
  values ('10000000-0000-0000-0000-0000000001a1', w, 'easy', 'goblin-gustav', 1, 5, '{}');
  select * into r from tests.poll(y);
  perform tests.ok(r.match_id is null, 'an opponent with an open match is skipped');
  update public.matches set result = 'abandoned', finished_at = now() where id = '10000000-0000-0000-0000-0000000001a1';
  perform public.rr_queue_leave(y);

  -- The window of the longer waiting one counts, here the one who asks.
  perform public.rr_queue_leave(w);
  perform tests.poll(y);
  perform tests.waits(y, '1 second');
  insert into public.match_queue values (w, 5, clock_timestamp() - interval '16 seconds', clock_timestamp());
  select * into r from tests.poll(w);
  perform tests.ok(r.match_id is not null and r.waited_ms between 16000 and 17000,
                   'the window of the longer waiting one counts, also if he is the one who asks');
  m := public.rr_online_match(w, r.match_id);
  perform tests.ok(m ->> 'kind' = 'ranked' and m ->> 'player_a' = y::text and m ->> 'player_b' = w::text
                   and (m ->> 'seed')::bigint = 99 and (m ->> 'engine_version')::integer = 5
                   and (m ->> 'deadline_ms')::integer between 20000 and 25000,
                   format('a ranked match; the one who was found is player A (got %s)', m));
  perform tests.ok(m -> 'setups' -> 0 = public.rr_deck_setup(y) and m -> 'setups' -> 1 = public.rr_deck_setup(w),
                   'with the snapshots of both decks');
  perform tests.eq((select count(*) from public.match_queue), 0::bigint, 'both have left the queue');

  perform tests.ok((select p.match_id = r.match_id and p.waited_ms = 0 from tests.poll(y) as p),
                   'the other player gets the same match with his next poll');
  perform tests.eq(public.rr_queue_leave(y), r.match_id, 'or when he leaves the queue');
  perform tests.eq((select count(*) from public.match_queue), 0::bigint, 'he does not enter the queue again');
  perform public.rr_finish_online(w, r.match_id, 0, '[]', 'draw', array[0, 0], array[0, 0], array[1, 1], array[0, 0], array[false, false]);

  -- The longest waiting opponent within the window: X before W, although W is closer.
  update public.profiles set elo = 1190 where id = w;
  perform tests.poll(w, 7);
  perform tests.poll(x, 8);
  update public.match_queue set engine_version = 5;
  perform tests.waits(w, '3 seconds');
  perform tests.waits(x, '10 seconds');
  select * into r from tests.poll(y);
  perform tests.eq(public.rr_online_match(y, r.match_id) ->> 'player_a', x::text, 'the longest waiting opponent is chosen');
  perform tests.eq((select array_agg(user_id) from public.match_queue), array[w], 'the third player keeps waiting');
  perform public.rr_queue_leave(w);
end;
$$;

-- An invitation of a matched player is withdrawn.
do $$
declare
  x constant uuid := '00000000-0000-0000-0000-0000000001a2';
  y constant uuid := '00000000-0000-0000-0000-0000000001a3';
  r record;
begin
  perform public.rr_finish_online(x, public.rr_open_online_match_id(x), 0, '[]', 'abandoned', array[0, 0], null, null, null, null);
  update public.profiles set elo = 1240 where id = x;
  perform public.rr_invite_create(x, null, 'QQQQQQQQ', 5, 60000);
  perform tests.poll(x);
  select * into r from tests.poll(y);
  perform tests.ok(r.match_id is not null and not exists (select 1 from public.match_invites where host_id = x),
                   'the invitation of a player who is matched is withdrawn');
end;
$$;

reset role;
