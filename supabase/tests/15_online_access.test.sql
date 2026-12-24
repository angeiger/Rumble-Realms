-- =============================================================================
-- What clients can see and do with online matches: the views online_matches and
-- open_invites, match_invites and match_queue, the server functions, and the
-- policy on realtime.messages. Players (all with names):
--   J = ...1b1, K = ...1b2 (play against each other; J challenges L)
--   L = ...1b3 (friend of J), M = ...1b4 (outsider, bot match open)
-- =============================================================================

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000001b1'),
  ('00000000-0000-0000-0000-0000000001b2'),
  ('00000000-0000-0000-0000-0000000001b3'),
  ('00000000-0000-0000-0000-0000000001b4');
update public.profiles set username = 'Jule_1b1' where id = '00000000-0000-0000-0000-0000000001b1';
update public.profiles set username = 'Kai_1b2' where id = '00000000-0000-0000-0000-0000000001b2';
update public.profiles set username = 'Lea_1b3' where id = '00000000-0000-0000-0000-0000000001b3';
update public.profiles set username = 'Max_1b4' where id = '00000000-0000-0000-0000-0000000001b4';
insert into public.matches
  (id, kind, player_a, player_b, seed, engine_version, setup, setup_b, picks, missed_b, draft_at, deadline_at) values
  ('10000000-0000-0000-0000-0000000001b1', 'ranked',
   '00000000-0000-0000-0000-0000000001b1', '00000000-0000-0000-0000-0000000001b2', 9007199254740991, 5,
   '{"deck": ["a"]}', '{"deck": ["b"]}', '[1, 2]', 1, now() + interval '10 seconds', now() + interval '27 seconds');
insert into public.matches (id, player_a, bot_level, bot_profile, seed, engine_version, setup) values
  ('10000000-0000-0000-0000-0000000001b4', '00000000-0000-0000-0000-0000000001b4', 'easy', 'goblin-gustav', 1, 5, '{}');
delete from public.match_invites;
insert into public.match_invites (id, host_id, to_id, code, engine_version, expires_at) values
  ('40000000-0000-0000-0000-0000000001b1', '00000000-0000-0000-0000-0000000001b1',
   '00000000-0000-0000-0000-0000000001b3', 'JJJJJJJJ', 5, now() + interval '3 minutes'),
  ('40000000-0000-0000-0000-0000000001b2', '00000000-0000-0000-0000-0000000001b2', null, 'KKKKKKKK', 5,
   now() + interval '30 minutes'),
  ('40000000-0000-0000-0000-0000000001b3', '00000000-0000-0000-0000-0000000001b3', null, 'LLLLLLLL', 5, now());
insert into public.match_queue values ('00000000-0000-0000-0000-0000000001b3', 5, now(), now());

-- ---- Shape of the views (OnlineMatchViewRow and OpenInviteRow in protocol.ts) ----------
do $$
begin
  perform tests.eq(
    (select array_agg(column_name::text order by ordinal_position) from information_schema.columns
      where table_schema = 'public' and table_name = 'online_matches'),
    array['id', 'kind', 'seed', 'engine_version', 'player_a', 'player_b', 'name_a', 'name_b', 'setup_a', 'setup_b',
          'picks', 'result', 'missed_a', 'missed_b', 'deadline_ms', 'draft_ms'],
    'online_matches has exactly the columns of OnlineMatchViewRow');
  perform tests.eq(
    (select array_agg(column_name::text order by ordinal_position) from information_schema.columns
      where table_schema = 'public' and table_name = 'open_invites'),
    array['id', 'code', 'host_id', 'host_name', 'to_id', 'to_name', 'expires_ms'],
    'open_invites has exactly the columns of OpenInviteRow');
  perform tests.eq(
    (select bool_and(c.reloptions @> array['security_invoker=true']) from pg_class as c
      where c.oid in ('public.online_matches'::regclass, 'public.open_invites'::regclass)),
    true, 'both views run with the rights of the reader');
  perform tests.ok(not has_table_privilege('service_role', 'public.online_matches', 'SELECT')
                   and not has_table_privilege('service_role', 'public.open_invites', 'SELECT'),
                   'only authenticated may read the views');
end;
$$;

-- ---- J (player A, host of a challenge) --------------------------------------------------
select tests.authenticate('00000000-0000-0000-0000-0000000001b1');
set role authenticated;
do $$
declare
  m record;
  i record;
begin
  select * into strict m from public.online_matches;
  perform tests.ok(m.id = '10000000-0000-0000-0000-0000000001b1' and m.kind = 'ranked' and m.seed = 9007199254740991
                   and m.name_a = 'Jule_1b1' and m.name_b = 'Kai_1b2'
                   and m.setup_a = '{"deck": ["a"]}' and m.setup_b = '{"deck": ["b"]}'
                   and m.picks = '[1, 2]' and m.result = 'pending' and m.missed_a = 0 and m.missed_b = 1,
                   format('player A reads the match with both names and decks (got %s)', m));
  perform tests.ok(m.draft_ms between 5000 and 10000 and m.deadline_ms - m.draft_ms = 17000,
                   'remaining times in milliseconds');
  perform tests.eq(json_typeof(to_json(m) -> 'deadline_ms'), 'number', 'times are JSON numbers');
  select * into strict i from public.open_invites;
  perform tests.ok(i.id = '40000000-0000-0000-0000-0000000001b1' and i.code = 'JJJJJJJJ' and i.host_name = 'Jule_1b1'
                   and i.to_name = 'Lea_1b3' and i.expires_ms between 170000 and 180000,
                   format('the host reads his challenge (got %s)', i));
end;
$$;
select tests.throws('select * from public.match_queue', '42501', 'clients cannot read the queue');
select tests.throws('select count(*) from public.match_queue', '42501', 'not even count it');
select tests.throws($$insert into public.match_queue values ('00000000-0000-0000-0000-0000000001b1', 5, now(), now())$$,
                    '42501', 'clients cannot enter the queue directly');
select tests.throws($$insert into public.match_invites (host_id, code, engine_version, expires_at) values ('00000000-0000-0000-0000-0000000001b1', 'ABABABAB', 5, now())$$,
                    '42501', 'clients cannot create an invitation directly');
select tests.throws($$update public.match_invites set expires_at = now() + interval '1 year'$$,
                    '42501', 'clients cannot change an invitation');
select tests.throws($$delete from public.match_invites$$, '42501', 'clients cannot delete an invitation directly');
select tests.throws($$update public.matches set deadline_at = now() + interval '1 year'$$,
                    '42501', 'clients cannot change the clock');
select tests.throws($$update public.online_matches set picks = '[]'$$, '42501', 'clients cannot write through online_matches');
select tests.throws($$delete from public.open_invites$$, '42501', 'clients cannot write through open_invites');
select tests.throws($$select public.rr_append_pick('00000000-0000-0000-0000-0000000001b1', '10000000-0000-0000-0000-0000000001b1', 2, 1, array[0,0], null, 1000)$$,
                    '42501', 'clients cannot append a pick directly');
select tests.throws($$select public.rr_finish_online('00000000-0000-0000-0000-0000000001b1', '10000000-0000-0000-0000-0000000001b1', 2, '[1,2]', 'a_won', array[0,0], array[99,0], array[5,1], array[999,0], array[true,false])$$,
                    '42501', 'clients cannot book a match directly');
select tests.throws($$select public.rr_send('match:10000000-0000-0000-0000-0000000001b1', 'state', '{}')$$,
                    '42501', 'clients cannot send through rr_send');
select tests.throws($$select * from public.rr_queue_poll('00000000-0000-0000-0000-0000000001b1', 9999, 0, 1, 1, 1, 5, 1)$$,
                    '42501', 'clients cannot search with their own rules');
reset role;

-- ---- K (player B), L (challenged friend), M (outsider) -----------------------------------
select tests.authenticate('00000000-0000-0000-0000-0000000001b2');
set role authenticated;
select tests.eq((select array_agg(name_a || ' ' || name_b) from public.online_matches), array['Jule_1b1 Kai_1b2'],
                'player B reads the same match');
select tests.eq((select array_agg(code) from public.open_invites), array['KKKKKKKK'],
                'K sees his own link, not the challenge of J to L');
reset role;

select tests.authenticate('00000000-0000-0000-0000-0000000001b3');
set role authenticated;
select tests.eq((select count(*) from public.online_matches), 0::bigint, 'L sees no match of others');
select tests.eq((select array_agg(code || ' ' || host_name || ' ' || to_name) from public.open_invites),
                array['JJJJJJJJ Jule_1b1 Lea_1b3'], 'L sees the challenge to her, but not her own expired link');
reset role;

select tests.authenticate('00000000-0000-0000-0000-0000000001b4');
set role authenticated;
select tests.eq((select count(*) from public.online_matches), 0::bigint, 'the own bot match is no online match');
select tests.eq((select count(*) from public.open_invites), 0::bigint, 'M sees no invitations, not even links');
select tests.eq((select count(*) from public.match_invites), 0::bigint, 'nor through the table');
reset role;

select tests.clear_auth();
set role authenticated;
select tests.eq((select count(*) from public.online_matches), 0::bigint, 'no user id: no matches');
select tests.eq((select count(*) from public.open_invites), 0::bigint, 'no user id: no invitations');
reset role;
set role anon;
select tests.throws('select * from public.online_matches', '42501', 'anon cannot read online_matches');
select tests.throws('select * from public.open_invites', '42501', 'anon cannot read open_invites');
reset role;

-- A finished match stays readable, without a clock.
update public.matches set result = 'abandoned', deadline_at = null, finished_at = now(),
                          draft_at = now() - interval '40 days'
 where id = '10000000-0000-0000-0000-0000000001b1';
select tests.authenticate('00000000-0000-0000-0000-0000000001b1');
set role authenticated;
select tests.ok((select result = 'abandoned' and deadline_ms is null and draft_ms < -3000000000 from public.online_matches),
                'a match from weeks ago: no clock, and no overflow');
reset role;

-- ---- Realtime: who may receive what ----------------------------------------------------------
-- Realtime sets realtime.topic to the channel, puts rows with this topic into
-- realtime.messages and reads them with the rights of the client.
delete from realtime.messages;
create function tests.may_receive(who uuid, channel text, kind text default 'broadcast')
returns boolean
language plpgsql
as $$
declare
  n bigint;
begin
  reset role;
  delete from realtime.messages;
  insert into realtime.messages (topic, extension, payload, event, private) values (channel, kind, '{}', 'x', true);
  perform set_config('realtime.topic', channel, true);
  perform tests.authenticate(who);
  set local role authenticated;
  select count(*) into n from realtime.messages;
  reset role;
  perform tests.clear_auth();
  return n = 1;
end;
$$;

do $$
declare
  j constant uuid := '00000000-0000-0000-0000-0000000001b1';
  k constant uuid := '00000000-0000-0000-0000-0000000001b2';
  m constant uuid := '00000000-0000-0000-0000-0000000001b4';
  channel constant text := 'match:10000000-0000-0000-0000-0000000001b1';
  t text;
begin
  perform tests.ok(tests.may_receive(j, channel), 'player A receives the channel of the match');
  perform tests.ok(tests.may_receive(k, channel), 'player B, too');
  perform tests.ok(not tests.may_receive(m, channel), 'an outsider does not');
  perform tests.ok(not tests.may_receive(null, channel), 'nor somebody without a user id');
  perform tests.ok(not tests.may_receive(j, channel, 'presence'), 'broadcast only, no presence');
  perform tests.ok(not tests.may_receive(m, 'match:10000000-0000-0000-0000-0000000001b4'), 'a bot match has no channel');
  perform tests.ok(tests.may_receive(j, 'user:' || j), 'everybody receives his own channel');
  perform tests.ok(not tests.may_receive(k, 'user:' || j), 'nobody the one of another player');
  perform tests.ok(not tests.may_receive(null, 'user:' || j), 'nor without a user id');
  foreach t in array array['match:', 'match:x', 'match:%', 'user:', 'user:%', 'room', channel || ' ', upper(channel),
                           'match:10000000-0000-0000-0000-0000000001bz', 'xmatch:10000000-0000-0000-0000-0000000001b1'] loop
    perform tests.ok(not tests.may_receive(j, t), format('no access to the channel "%s", and no error', t));
  end loop;
end;
$$;

select tests.authenticate('00000000-0000-0000-0000-0000000001b1');
set role authenticated;
select set_config('realtime.topic', 'match:10000000-0000-0000-0000-0000000001b1', false);
select tests.throws($$insert into realtime.messages (topic, extension, payload, event) values ('match:10000000-0000-0000-0000-0000000001b1', 'broadcast', '{}', 'state')$$,
                    '42501', 'a player cannot send on the channel of his match');
select set_config('realtime.topic', 'user:00000000-0000-0000-0000-0000000001b1', false);
select tests.throws($$insert into realtime.messages (topic, extension, payload, event) values ('user:00000000-0000-0000-0000-0000000001b1', 'broadcast', '{}', 'x')$$,
                    '42501', 'nor on his own channel');
reset role;
select set_config('realtime.topic', '', false);
select tests.clear_auth();
do $$
begin
  perform tests.eq((select array_agg(policyname || ' ' || cmd || ' ' || array_to_string(roles, ',')) from pg_policies
                     where schemaname = 'realtime'),
                   array['rumble realms: players receive own channels SELECT authenticated'],
                   'the only policy on realtime.messages is the one for receiving');
end;
$$;
delete from realtime.messages;
