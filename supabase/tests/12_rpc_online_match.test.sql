-- =============================================================================
-- Matches between two humans while they run (D-099): rr_new_online_match,
-- rr_online_match, rr_open_online_match, rr_append_pick, rr_finish_online, the
-- Realtime messages, and what rr_create_match / rr_finish_match do with them.
-- Called as service_role like the Edge Function. Players:
--   P = ...c1 "Paul_c1"   gold 50
--   Q = ...c2 "Quinn_c2"  elo 1090, gold 5, archer level 3
--   R = ...c3 "Rosa_c3"   outsider
-- =============================================================================

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000c2'),
  ('00000000-0000-0000-0000-0000000000c3');
update public.profiles set username = 'Paul_c1', gold = 50 where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set username = 'Quinn_c2', gold = 5, elo = 1090
  where id = '00000000-0000-0000-0000-0000000000c2';
update public.profiles set username = 'Rosa_c3' where id = '00000000-0000-0000-0000-0000000000c3';
update public.player_cards set level = 3, unlocked_upgrades = 5
  where user_id = '00000000-0000-0000-0000-0000000000c2' and card_id = 'archer';
-- The id of a match under test, readable for every role.
create table tests.vars (name text primary key, id uuid);
grant select, insert, update, delete on tests.vars to public;
delete from realtime.messages;

set role service_role;

-- ---- Create and read ----------------------------------------------------------
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-0000000000c1';
  q constant uuid := '00000000-0000-0000-0000-0000000000c2';
  r constant uuid := '00000000-0000-0000-0000-0000000000c3';
  mid uuid;
  m jsonb;
begin
  perform tests.eq(public.rr_open_online_match(p), null::jsonb, 'no open online match: NULL');
  perform tests.eq(public.rr_online_match(p, null), null::jsonb, 'no match id: NULL');

  mid := public.rr_new_online_match('ranked', p, q, public.rr_deck_setup(p), public.rr_deck_setup(q),
                                   9007199254740991, 5, 25000);
  insert into tests.vars values ('m1', mid);
  m := public.rr_online_match(p, mid);
  perform tests.eq((select array_agg(k order by k) from jsonb_object_keys(m) as k),
                   array['bookings', 'deadline_ms', 'draft_ms', 'engine_version', 'id', 'kind', 'missed', 'picks',
                         'player_a', 'player_b', 'result', 'seed', 'setups'],
                   'rr_online_match returns exactly the fields of OnlineMatchRow');
  perform tests.eq(m - 'deadline_ms' - 'draft_ms' - 'setups',
                   jsonb_build_object('id', mid, 'kind', 'ranked', 'seed', 9007199254740991, 'engine_version', 5,
                                      'player_a', p, 'player_b', q, 'picks', '[]'::jsonb, 'result', 'pending',
                                      'missed', '[0, 0]'::jsonb, 'bookings', null),
                   'a new match has no picks, no missed picks and no bookings');
  perform tests.eq(m -> 'setups',
    '[{"deck": ["archer", "knight", "skeleton", "healer"],
       "levels": {"archer": 1, "knight": 1, "skeleton": 1, "healer": 1},
       "upgrades": {"archer": 0, "knight": 0, "skeleton": 0, "healer": 0}},
      {"deck": ["archer", "knight", "skeleton", "healer"],
       "levels": {"archer": 3, "knight": 1, "skeleton": 1, "healer": 1},
       "upgrades": {"archer": 5, "knight": 0, "skeleton": 0, "healer": 0}}]'::jsonb,
    'setups are the snapshots of player A and player B');
  perform tests.ok((m ->> 'deadline_ms')::integer between 20000 and 25000, 'the first deadline is p_turn_ms from now');
  perform tests.ok((m ->> 'draft_ms')::integer between -5000 and 0, 'the first draft is open');

  perform tests.eq(public.rr_online_match(q, mid) ->> 'id', mid::text, 'player B reads the match, too');
  perform tests.eq(public.rr_online_match(r, mid), null::jsonb, 'an outsider does not');
  perform tests.eq(public.rr_open_online_match(p) ->> 'id', mid::text, 'it is the open match of player A');
  perform tests.eq(public.rr_open_online_match(q) ->> 'id', mid::text, 'it is the open match of player B');
  perform tests.eq(public.rr_open_online_match(r), null::jsonb, 'the outsider has no open match');

  perform tests.throws_rr(format('select public.rr_new_online_match(''ranked'', %L, %L, ''{}'', ''{}'', 1, 5, 0)', r, r),
                          'bad_request', 'turn time 0: rr:bad_request');
  perform tests.throws_rr(format('select public.rr_new_online_match(''ranked'', %L, %L, ''{}'', ''{}'', -1, 5, 1)', r, r),
                          'bad_request', 'invalid numbers of a new match: rr:bad_request');
end;
$$;

-- ---- The functions for bot matches ---------------------------------------------
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-0000000000c1';
  q constant uuid := '00000000-0000-0000-0000-0000000000c2';
  mid uuid := (select v.id from tests.vars as v where v.name = 'm1');
  who uuid;
begin
  foreach who in array array[p, q] loop
    perform tests.throws_rr(
      format('select * from public.rr_create_match(%L, ''easy'', ''goblin-gustav'', 1, 5)', who),
      'match_pending', 'no bot match during an online match, on either side: rr:match_pending');
    perform tests.throws_rr(
      format('select * from public.rr_finish_match(%L, %L, ''a_won'', ''[]'', 100, 5, 0, true)', who, mid),
      'match_not_found', 'rr_finish_match does not know online matches: rr:match_not_found');
  end loop;
  perform tests.eq(public.rr_online_match(p, mid) ->> 'result', 'pending', 'the online match still runs');
end;
$$;

-- ---- rr_append_pick ----------------------------------------------------------------
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-0000000000c1';
  q constant uuid := '00000000-0000-0000-0000-0000000000c2';
  r constant uuid := '00000000-0000-0000-0000-0000000000c3';
  mid uuid := (select v.id from tests.vars as v where v.name = 'm1');
  call text := format('select public.rr_append_pick(%%L, %L, %%s)', mid);
  m jsonb;
  msg record;
begin
  perform tests.throws_rr(format(call, r, '0, 1, array[0,0], null, 1000'), 'match_not_found',
                          'a pick by an outsider: rr:match_not_found');
  perform tests.throws_rr(format('select public.rr_append_pick(%L, %L, 0, 1, array[0,0], null, 1000)', p, gen_random_uuid()),
                          'match_not_found', 'a pick in an unknown match: rr:match_not_found');
  perform tests.throws_rr(format(call, p, '1, 1, array[0,0], null, 1000'), 'stale', 'wrong pick number: rr:stale');
  perform tests.throws_rr(format(call, p, 'null, 1, array[0,0], null, 1000'), 'stale', 'no pick number: rr:stale');
  perform tests.throws_rr(format(call, p, '0, -1, array[0,0], null, 1000'), 'bad_request', 'negative slot: rr:bad_request');
  perform tests.throws_rr(format(call, p, '0, null, array[0,0], null, 1000'), 'bad_request', 'no slot: rr:bad_request');
  perform tests.throws_rr(format(call, p, '0, 1, array[0], null, 1000'), 'bad_request', 'one missed counter: rr:bad_request');
  perform tests.throws_rr(format(call, p, '0, 1, array[0,null], null, 1000'), 'bad_request', 'NULL missed counter: rr:bad_request');
  perform tests.throws_rr(format(call, p, '0, 1, array[-1,0], null, 1000'), 'bad_request', 'negative missed counter: rr:bad_request');
  perform tests.throws_rr(format(call, p, '0, 1, null, null, 1000'), 'bad_request', 'no missed counters: rr:bad_request');
  perform tests.throws_rr(format(call, p, '0, 1, array[0,0], -5, 1000'), 'bad_request', 'negative draft time: rr:bad_request');
  perform tests.throws_rr(format(call, p, '0, 1, array[0,0], null, 0'), 'bad_request', 'turn time 0: rr:bad_request');
  perform tests.throws_rr(format(call, p, '0, 1, array[0,0], null, null'), 'bad_request', 'no turn time: rr:bad_request');
  perform tests.eq(public.rr_online_match(p, mid) -> 'picks', '[]'::jsonb, 'failed calls append nothing');
  perform tests.eq((select count(*) from realtime.messages), 0::bigint, 'failed calls send nothing');

  -- Inside a draft: the opening of the draft stays.
  m := public.rr_append_pick(p, mid, 0, 2, array[0, 0], null, 17000);
  perform tests.ok(m -> 'picks' = '[2]'::jsonb and (m ->> 'deadline_ms')::integer between 12000 and 17000
                   and (m ->> 'draft_ms')::integer <= 0,
                   format('a pick inside a draft: 17 s for the next one (got %s)', m));
  select * into msg from realtime.messages;
  perform tests.ok(msg.topic = 'match:' || mid and msg.event = 'state' and msg.private and msg.extension = 'broadcast',
                   'the state goes to the private channel of the match');
  perform tests.eq(msg.payload, jsonb_build_object('picks', m -> 'picks', 'result', 'pending', 'missed', m -> 'missed',
                                                   'deadlineMs', m -> 'deadline_ms', 'draftMs', m -> 'draft_ms'),
                   'the message is the OnlineMatchState');

  -- The pick that ends the draft: the time counts from the next draft.
  m := public.rr_append_pick(q, mid, 1, 0, array[0, 1], 30000, 17000);
  perform tests.ok(m -> 'picks' = '[2, 0]'::jsonb and m -> 'missed' = '[0, 1]'::jsonb
                   and (m ->> 'draft_ms')::integer between 25000 and 30000
                   and (m ->> 'deadline_ms')::integer - (m ->> 'draft_ms')::integer = 17000,
                   format('after a draft the clock starts when the battle has been shown (got %s)', m));
  -- An early pick while the other app still shows the battle.
  m := public.rr_append_pick(p, mid, 2, 1, array[0, 0], null, 17000);
  perform tests.ok((m ->> 'draft_ms')::integer between 20000 and 30000
                   and (m ->> 'deadline_ms')::integer - (m ->> 'draft_ms')::integer = 17000,
                   'an early pick does not shorten the time of the opponent');
  perform tests.throws_rr(format(call, p, '2, 1, array[0,0], null, 1000'), 'stale', 'the same pick again: rr:stale');

  perform tests.throws_rr(format('select public.rr_append_pick(%L, ''10000000-0000-0000-0000-00000000a0b0'', 0, 1, array[0,0], null, 1000)',
                                 '00000000-0000-0000-0000-00000000000a'),
                          'match_not_found', 'a bot match has no picks of this kind: rr:match_not_found');
end;
$$;

-- An overdue pick shows as a negative time, also after many days.
update public.matches set draft_at = now() - interval '61 days', deadline_at = now() - interval '60 days'
 where id = (select v.id from tests.vars as v where v.name = 'm1');
do $$
begin
  perform tests.ok(
    (public.rr_open_online_match('00000000-0000-0000-0000-0000000000c1') ->> 'deadline_ms')::bigint
      between -5185000000 and -5184000000,
    'an overdue pick has a negative time, beyond the range of integer, too');
end;
$$;

-- ---- rr_finish_online: errors ----------------------------------------------------
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-0000000000c1';
  r constant uuid := '00000000-0000-0000-0000-0000000000c3';
  mid uuid := (select v.id from tests.vars as v where v.name = 'm1');
  call text := format('select public.rr_finish_online(%%L, %L, %%s)', mid);
  before text := (select string_agg(x::text, '|' order by x.id) from public.profiles as x);
begin
  perform tests.throws_rr(format(call, r, $a$3, '[2,0,1]', 'a_won', array[0,0], array[20,-20], array[1,1], array[0,10], array[true,false]$a$),
                          'match_not_found', 'finish by an outsider: rr:match_not_found');
  perform tests.throws_rr(format(call, p, $a$2, '[2,0,1]', 'a_won', array[0,0], array[20,-20], array[1,1], array[0,10], array[true,false]$a$),
                          'stale', 'another pick came first: rr:stale');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'pending', array[0,0], null, null, null, null$a$),
                          'bad_request', 'result pending: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', null, array[0,0], null, null, null, null$a$),
                          'bad_request', 'no result: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '{}', 'a_won', array[0,0], array[20,-20], array[1,1], array[0,10], array[true,false]$a$),
                          'bad_request', 'picks as object: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, null, 'a_won', array[0,0], array[20,-20], array[1,1], array[0,10], array[true,false]$a$),
                          'bad_request', 'no picks: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0]', 'a_won', array[0,0], array[20,-20], array[1,1], array[0,10], array[true,false]$a$),
                          'bad_request', 'fewer picks than stored: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,1,1,0]', 'a_won', array[0,0], array[20,-20], array[1,1], array[0,10], array[true,false]$a$),
                          'bad_request', 'a stored pick changed: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1,"x"]', 'a_won', array[0,0], array[20,-20], array[1,1], array[0,10], array[true,false]$a$),
                          'bad_request', 'a pick that is no number: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'a_won', array[0], array[20,-20], array[1,1], array[0,10], array[true,false]$a$),
                          'bad_request', 'one missed counter: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'a_won', array[0,0], null, null, null, null$a$),
                          'bad_request', 'ranked result without bookings: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'a_won', array[0,0], array[20], array[1,1], array[0,10], array[true,false]$a$),
                          'bad_request', 'Elo for one side only: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'a_won', array[0,0], array[20,null], array[1,1], array[0,10], array[true,false]$a$),
                          'bad_request', 'NULL Elo change: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'a_won', array[0,0], array[20,-20], array[1,6], array[0,10], array[true,false]$a$),
                          'bad_request', 'arena 6: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'a_won', array[0,0], array[20,-20], array[1,1], array[0,-1], array[true,false]$a$),
                          'bad_request', 'negative gold: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'a_won', array[0,0], array[20,-20], array[1,1], array[0,10], array[false,true]$a$),
                          'bad_request', 'a pack for the loser: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'draw', array[0,0], array[0,0], array[1,1], array[0,0], array[true,false]$a$),
                          'bad_request', 'a pack after a draw: rr:bad_request');
  perform tests.throws_rr(format(call, p, $a$3, '[2,0,1]', 'abandoned', array[0,0], array[0,0], array[1,1], array[0,0], array[false,false]$a$),
                          'bad_request', 'abandoned with bookings: rr:bad_request');
  perform tests.eq((select string_agg(x::text, '|' order by x.id) from public.profiles as x), before,
                   'failed calls book nothing');
  perform tests.eq(public.rr_online_match(p, mid) ->> 'result', 'pending', 'failed calls leave the match running');
end;
$$;

-- ---- rr_finish_online: ranked, B wins --------------------------------------------
reset role;
delete from realtime.messages;
set role service_role;
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-0000000000c1';
  q constant uuid := '00000000-0000-0000-0000-0000000000c2';
  mid uuid := (select v.id from tests.vars as v where v.name = 'm1');
  m jsonb;
  pack public.packs;
  row public.matches;
begin
  m := public.rr_finish_online(p, mid, 3, '[2, 0, 1, 1]', 'b_won', array[0, 0], array[-1200, 25], array[1, 2],
                               array[10, 0], array[false, true]);
  select * into pack from public.packs where match_id = mid;
  perform tests.ok(pack.user_id = q and pack.kind = 'match' and not pack.opened, 'the winner B gets an unopened pack');
  perform tests.eq(m -> 'bookings',
                   jsonb_build_array(
                     '{"eloDelta": -1200, "gold": 10, "arenaUnlocked": false, "packId": null, "pairLimit": false}'::jsonb,
                     jsonb_build_object('eloDelta', 25, 'gold', 0, 'arenaUnlocked', true, 'packId', pack.id,
                                        'pairLimit', false)),
                   'the bookings of both sides');
  perform tests.ok(m ->> 'result' = 'b_won' and m -> 'picks' = '[2, 0, 1, 1]'::jsonb and m -> 'deadline_ms' = 'null'::jsonb,
                   'the finished match has all picks and no clock');
  perform tests.ok((select elo = 0 and games_played = 1 and gold = 60 and highest_arena = 1
                      from public.profiles as x where x.id = p),
                   'A: Elo stops at 0, one game, consolation gold');
  perform tests.ok((select elo = 1115 and games_played = 1 and gold = 5 and highest_arena = 2
                      from public.profiles as x where x.id = q),
                   'B: Elo, one game, new arena');
  select * into row from public.matches as x where x.id = (select v.id from tests.vars as v where v.name = 'm1');
  perform tests.ok(row.elo_delta_a = -1200 and row.elo_delta_b = 25 and row.finished_at is not null,
                   'the match stores the Elo changes of both sides');
  perform tests.ok((select count(*) = 1 and bool_and(event = 'state' and topic = 'match:' || row.id
                                                    and payload ->> 'result' = 'b_won'
                                                    and payload -> 'deadlineMs' = 'null'::jsonb)
                      from realtime.messages),
                   'the result is sent to both players');

  perform tests.throws_rr(
    format($f$select public.rr_finish_online(%L, %L, 4, '[2,0,1,1]', 'b_won', array[0,0], array[-20,20], array[1,1], array[10,0], array[false,true])$f$, q, row.id),
    'match_not_pending', 'a second finish: rr:match_not_pending');
  perform tests.throws_rr(format('select public.rr_append_pick(%L, %L, 4, 1, array[0,0], null, 1000)', p, row.id),
                          'match_not_pending', 'a pick after the end: rr:match_not_pending');
  perform tests.eq((select sum(games_played) from public.profiles as x where x.id in (p, q)), 2::bigint,
                   'nothing is booked twice');
  perform tests.eq(public.rr_open_online_match(p), null::jsonb, 'A has no open match any more');
  perform tests.eq(public.rr_online_match(q, row.id) ->> 'result', 'b_won', 'the finished match can still be read');
end;
$$;

-- ---- Friendly and abandoned matches book nothing -----------------------------------
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-0000000000c1';
  q constant uuid := '00000000-0000-0000-0000-0000000000c2';
  before text := (select string_agg(x::text, '|' order by x.id) from public.profiles as x where x.id in (p, q));
  mid uuid;
  m jsonb;
begin
  mid := public.rr_new_online_match('friendly', q, p, '{}', '{}', 1, 5, 25000);
  perform tests.throws_rr(
    format($f$select public.rr_finish_online(%L, %L, 0, '[]', 'a_won', array[0,0], array[20,-20], array[1,1], array[0,0], array[false,false])$f$, p, mid),
    'bad_request', 'friendly match with bookings: rr:bad_request');
  m := public.rr_finish_online(p, mid, 0, '[]', 'a_won', array[0, 2], null, null, null, null);
  perform tests.ok(m ->> 'result' = 'a_won' and m -> 'bookings' = 'null'::jsonb and m -> 'missed' = '[0, 2]'::jsonb,
                   'a friendly match ends without bookings');
  mid := public.rr_new_online_match('ranked', q, p, '{}', '{}', 1, 5, 25000);
  m := public.rr_finish_online(p, mid, 0, '[]', 'abandoned', array[0, 0], null, null, null, null);
  perform tests.ok(m ->> 'result' = 'abandoned' and m -> 'bookings' = 'null'::jsonb, 'abandoned: closed without bookings');
  perform tests.eq((select string_agg(x::text, '|' order by x.id) from public.profiles as x where x.id in (p, q)), before,
                   'neither touches a profile (no game counted)');
end;
$$;

-- ---- Without Realtime everything is still booked --------------------------------------
reset role;
set client_min_messages = error;
alter function realtime.send(jsonb, text, text, boolean) rename to send_away;
set role service_role;
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-0000000000c1';
  q constant uuid := '00000000-0000-0000-0000-0000000000c2';
  mid uuid;
begin
  mid := public.rr_new_online_match('ranked', p, q, '{}', '{}', 1, 5, 25000);
  perform tests.eq(public.rr_append_pick(p, mid, 0, 1, array[0, 0], null, 1000) -> 'picks', '[1]'::jsonb,
                   'no function realtime.send: the pick is stored');
end;
$$;
reset role;
alter function realtime.send_away(jsonb, text, text, boolean) rename to send;
alter schema realtime rename to realtime_away;
set role service_role;
do $$
declare
  p constant uuid := '00000000-0000-0000-0000-0000000000c1';
  mid uuid := (public.rr_open_online_match(p) ->> 'id')::uuid;
begin
  perform tests.eq(public.rr_finish_online(p, mid, 1, '[1]', 'draw', array[0, 0], array[1, -1], array[1, 1], array[0, 0],
                                           array[false, false]) ->> 'result', 'draw',
                   'no schema realtime: the result is booked');
end;
$$;
reset role;
alter schema realtime_away rename to realtime;
alter table realtime.messages rename to messages_away;
set role service_role;
do $$
begin
  perform public.rr_send('user:x', 'invite', '{}');
  perform tests.pass('a failing realtime.send is only a warning');
end;
$$;
reset role;
alter table realtime.messages_away rename to messages;
revoke usage on schema realtime from service_role;
set role service_role;
do $$
begin
  perform public.rr_send('user:x', 'invite', '{}');
  perform tests.pass('missing rights on realtime are only a warning');
end;
$$;
reset role;
grant usage on schema realtime to service_role;
reset client_min_messages;
delete from realtime.messages;
drop table tests.vars;
