-- =============================================================================
-- Invitations: rr_invite_create, rr_invite_cancel, rr_invite_accept (D-099).
-- Called as service_role like the Edge Function. Players:
--   H = ...b1 "Hanna_b1"   host, friend of F
--   F = ...b2 "Frank_b2"   friend of H (F sent the request)
--   S = ...b3 "Sina_b3"    stranger; has an open request to H
--   N = ...b4              no name
-- =============================================================================

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000000b2'),
  ('00000000-0000-0000-0000-0000000000b3'),
  ('00000000-0000-0000-0000-0000000000b4');
update public.profiles set username = 'Hanna_b1' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set username = 'Frank_b2' where id = '00000000-0000-0000-0000-0000000000b2';
update public.profiles set username = 'Sina_b3' where id = '00000000-0000-0000-0000-0000000000b3';
insert into public.friendships (user_id, friend_id, status) values
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b1', 'accepted'),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b1', 'pending');
delete from realtime.messages;

-- The messages since the last call as 'topic event payload', sorted; and forgets them.
create function tests.take_messages()
returns text[]
language plpgsql
security definer
as $$
declare
  result text[];
begin
  select coalesce(array_agg(m.topic || ' ' || m.event || ' ' || m.payload::text order by m.topic, m.event), '{}')
    into result from realtime.messages as m;
  delete from realtime.messages;
  return result;
end;
$$;
grant execute on function tests.take_messages() to public;

set role service_role;

-- ---- rr_invite_create -----------------------------------------------------------
do $$
declare
  h constant uuid := '00000000-0000-0000-0000-0000000000b1';
  f constant uuid := '00000000-0000-0000-0000-0000000000b2';
  s constant uuid := '00000000-0000-0000-0000-0000000000b3';
  n constant uuid := '00000000-0000-0000-0000-0000000000b4';
  call constant text := 'select * from public.rr_invite_create(%L, %L, %L, %s, %s)';
  i record;
  j record;
begin
  perform tests.throws_rr(format(call, gen_random_uuid(), null, 'AAAAAAAA', 5, 1000), 'not_found', 'unknown host: rr:not_found');
  perform tests.throws_rr(format(call, n, null, 'AAAAAAAA', 5, 1000), 'username_missing', 'host without a name: rr:username_missing');
  perform tests.throws_rr(format(call, h, s, 'AAAAAAAA', 5, 1000), 'player_not_found', 'an open request is no friendship: rr:player_not_found');
  perform tests.throws_rr(format(call, f, s, 'AAAAAAAA', 5, 1000), 'player_not_found', 'challenge to a stranger: rr:player_not_found');
  perform tests.throws_rr(format(call, h, h, 'AAAAAAAA', 5, 1000), 'player_not_found', 'challenge to oneself: rr:player_not_found');
  perform tests.throws_rr(format(call, h, gen_random_uuid(), 'AAAAAAAA', 5, 1000), 'player_not_found', 'challenge to nobody: rr:player_not_found');
  perform tests.throws_rr(format(call, h, null, 'aaaaaaaa', 5, 1000), 'bad_request', 'code in lower case: rr:bad_request');
  perform tests.throws_rr(format(call, h, null, null, 5, 1000), 'bad_request', 'no code: rr:bad_request');
  perform tests.throws_rr(format(call, h, null, 'AAAAAAAA', 0, 1000), 'bad_request', 'engine version 0: rr:bad_request');
  perform tests.throws_rr(format(call, h, null, 'AAAAAAAA', 5, 0), 'bad_request', 'lifetime 0: rr:bad_request');
  perform tests.throws_rr(format(call, h, null, 'AAAAAAAA', 5, 'null'), 'bad_request', 'no lifetime: rr:bad_request');
  perform tests.eq((select count(*) from public.match_invites), 0::bigint, 'failed calls open no invitation');

  select * into i from public.rr_invite_create(h, null, 'AAAAAAAA', 5, 60000);
  perform tests.ok(i.id is not null and i.code = 'AAAAAAAA' and i.host_id = h and i.host_name = 'Hanna_b1'
                   and i.to_id is null and i.to_name is null and i.expires_ms = 60000,
                   format('an invitation link (got %s)', i));
  perform tests.eq(tests.take_messages(), '{}'::text[], 'a link is announced to nobody');

  -- A challenge replaces the link; the friendship was requested by the other side.
  select * into j from public.rr_invite_create(h, f, 'BBBBBBBB', 5, 60000);
  perform tests.ok(j.id <> i.id and j.to_id = f and j.to_name = 'Frank_b2', 'a challenge to a friend');
  perform tests.eq((select array_agg(x.code) from public.match_invites as x where x.host_id = h), array['BBBBBBBB'],
                   'the older invitation of the host is gone');
  perform tests.eq(tests.take_messages(), array['user:' || f || ' invite {}'], 'the friend is told');

  -- A failed attempt keeps the old one; the same code of one's own is no conflict.
  perform tests.throws_rr(format(call, s, null, 'BBBBBBBB', 5, 1000), 'stale', 'code of another open invitation: rr:stale');
  perform tests.throws_rr(format(call, s, null, 'BBBBBBBB', 5, 0), 'stale', 'the code is checked before the lifetime: rr:stale');
  perform tests.throws_rr(format(call, h, null, 'x', 5, 1000), 'bad_request', 'invalid replacement: rr:bad_request');
  perform tests.eq((select array_agg(x.code) from public.match_invites as x where x.host_id = h), array['BBBBBBBB'],
                   'a failed call keeps the older invitation');
  perform tests.eq(tests.take_messages(), '{}'::text[], 'a failed call sends nothing');
  perform tests.lives(format(call, h, null, 'BBBBBBBB', 5, 60000), 'the own older code can be used again');
  perform tests.eq(tests.take_messages(), array['user:' || f || ' invite {}'],
                   'the friend is told that the challenge was replaced by a link');
end;
$$;

-- The code of an expired invitation is free again.
update public.match_invites set expires_at = now() - interval '1 second'
 where host_id = '00000000-0000-0000-0000-0000000000b1';
select tests.lives($$select * from public.rr_invite_create('00000000-0000-0000-0000-0000000000b3', null, 'BBBBBBBB', 5, 60000)$$,
                   'an expired invitation does not block its code');
select tests.eq((select array_agg(host_id::text) from public.match_invites), array['00000000-0000-0000-0000-0000000000b3'],
                'the expired invitation with this code is deleted');

-- ---- rr_invite_cancel ------------------------------------------------------------
do $$
declare
  h constant uuid := '00000000-0000-0000-0000-0000000000b1';
  f constant uuid := '00000000-0000-0000-0000-0000000000b2';
  s constant uuid := '00000000-0000-0000-0000-0000000000b3';
  i uuid;
begin
  perform tests.eq(public.rr_invite_cancel(s, (select x.id from public.match_invites as x where x.host_id = s)) is not null,
                   true, 'the host withdraws a link');
  perform tests.take_messages();

  i := (select x.id from public.rr_invite_create(h, f, 'CCCCCCCC', 5, 60000) as x);
  perform tests.take_messages();
  perform tests.throws_rr(format('select public.rr_invite_cancel(%L, %L)', s, i), 'invite_not_found',
                          'withdrawn by a stranger: rr:invite_not_found');
  perform tests.throws_rr(format('select public.rr_invite_cancel(%L, %L)', h, gen_random_uuid()), 'invite_not_found',
                          'unknown invitation: rr:invite_not_found');
  perform tests.throws_rr(format('select public.rr_invite_cancel(%L, null)', h), 'invite_not_found',
                          'no invitation: rr:invite_not_found');
  perform tests.eq(public.rr_invite_cancel(h, i), i, 'the host withdraws the challenge');
  perform tests.eq(tests.take_messages(), array['user:' || f || ' invite {}'], 'the friend is told');
  perform tests.throws_rr(format('select public.rr_invite_cancel(%L, %L)', h, i), 'invite_not_found',
                          'withdrawn twice: rr:invite_not_found');

  i := (select x.id from public.rr_invite_create(h, f, 'CCCCCCCC', 5, 60000) as x);
  perform tests.take_messages();
  perform tests.eq(public.rr_invite_cancel(f, i), i, 'the challenged friend declines');
  perform tests.eq(tests.take_messages(), array['user:' || h || ' invite {}'], 'the host is told');

  i := (select x.id from public.rr_invite_create(h, f, 'CCCCCCCC', 5, 60000) as x);
  update public.match_invites set expires_at = now() where id = i;
  perform tests.throws_rr(format('select public.rr_invite_cancel(%L, %L)', f, i), 'invite_not_found',
                          'an expired invitation: rr:invite_not_found');
  perform tests.take_messages();
end;
$$;

-- ---- rr_invite_accept -------------------------------------------------------------
do $$
declare
  h constant uuid := '00000000-0000-0000-0000-0000000000b1';
  f constant uuid := '00000000-0000-0000-0000-0000000000b2';
  s constant uuid := '00000000-0000-0000-0000-0000000000b3';
  n constant uuid := '00000000-0000-0000-0000-0000000000b4';
  call constant text := 'select public.rr_invite_accept(%L, %L, 77, %s, 25000)';
  mid uuid;
  bot uuid;
  m jsonb;
begin
  -- The expired one of the block before is still stored.
  perform tests.throws_rr(format(call, f, 'CCCCCCCC', 5), 'invite_not_found', 'expired: rr:invite_not_found');

  perform public.rr_invite_create(h, f, 'DDDDDDDD', 5, 60000);
  perform public.rr_invite_create(f, null, 'EEEEEEEE', 5, 60000);
  insert into public.match_queue values (h, 5, now(), now()), (f, 5, now(), now());
  perform tests.take_messages();

  perform tests.throws_rr(format(call, gen_random_uuid(), 'DDDDDDDD', 5), 'not_found', 'unknown player: rr:not_found');
  perform tests.throws_rr(format(call, n, 'DDDDDDDD', 5), 'username_missing', 'player without a name: rr:username_missing');
  perform tests.throws_rr(format(call, f, 'ZZZZZZZZ', 5), 'invite_not_found', 'unknown code: rr:invite_not_found');
  perform tests.throws_rr(format(call, h, 'DDDDDDDD', 5), 'invite_self', 'the own invitation: rr:invite_self');
  perform tests.throws_rr(format(call, s, 'DDDDDDDD', 5), 'invite_not_found', 'a challenge to somebody else: rr:invite_not_found');
  perform tests.throws_rr(format(call, f, 'DDDDDDDD', 6), 'engine_mismatch', 'another engine version: rr:engine_mismatch');
  perform tests.throws_rr(format('select public.rr_invite_accept(%L, ''DDDDDDDD'', -1, 5, 25000)', f), 'bad_request',
                          'invalid seed: rr:bad_request');
  perform tests.throws_rr(format('select public.rr_invite_accept(%L, ''DDDDDDDD'', 1, 5, 0)', f), 'bad_request',
                          'turn time 0: rr:bad_request');

  -- Busy players, on both sides.
  bot := (select x.id from public.rr_create_match(s, 'easy', 'goblin-gustav', 1, 5) as x);
  perform tests.throws_rr(format(call, s, 'EEEEEEEE', 5), 'match_pending', 'own bot match open: rr:match_pending');
  perform public.rr_finish_match(s, bot, 'abandoned', '[]', 0, 0, 0, false);
  update public.decks set cards = array['archer', 'knight', 'skeleton', 'dragon'] where user_id = s;
  perform tests.throws_rr(format(call, s, 'EEEEEEEE', 5), 'deck_invalid', 'broken deck: rr:deck_invalid');
  update public.decks set cards = array['archer', 'knight', 'skeleton', 'healer'] where user_id = s;
  perform tests.eq(tests.take_messages(), '{}'::text[], 'failed calls send nothing');
  perform tests.eq((select count(*) from public.match_invites where host_id in (h, f)), 2::bigint,
                   'failed calls keep the invitations');

  mid := public.rr_invite_accept(f, 'DDDDDDDD', 77, 5, 25000);
  m := public.rr_online_match(h, mid);
  perform tests.ok(m ->> 'kind' = 'friendly' and m ->> 'player_a' = h::text and m ->> 'player_b' = f::text
                   and (m ->> 'seed')::bigint = 77 and (m ->> 'engine_version')::integer = 5
                   and (m ->> 'deadline_ms')::integer between 20000 and 25000,
                   format('the host is player A of the new friendly match (got %s)', m));
  perform tests.ok(m -> 'setups' -> 0 = public.rr_deck_setup(h) and m -> 'setups' -> 1 = public.rr_deck_setup(f),
                   'both decks are stored as snapshots');
  perform tests.eq((select count(*) from public.match_invites where host_id in (h, f)), 0::bigint,
                   'the invitations of both players are gone');
  perform tests.eq((select count(*) from public.match_queue where user_id in (h, f)), 0::bigint,
                   'both players have left the queue');
  perform tests.eq(tests.take_messages(),
                   array['user:' || h || ' match {"matchId": "' || mid || '"}', 'user:' || f || ' invite {}'],
                   'the host learns the id of the match, the challenge disappears');
  perform tests.throws_rr(format(call, s, 'DDDDDDDD', 5), 'invite_not_found', 'used: rr:invite_not_found');

  perform tests.throws_rr(format('select * from public.rr_invite_create(%L, null, ''FFFFFFFF'', 5, 1000)', f), 'match_pending',
                          'no invitation during a match, also as player B: rr:match_pending');
  perform public.rr_invite_create(s, null, 'FFFFFFFF', 5, 60000);
  perform tests.throws_rr(format(call, h, 'FFFFFFFF', 5), 'match_pending', 'open match as player A: rr:match_pending');
  perform tests.throws_rr(format(call, f, 'FFFFFFFF', 5), 'match_pending', 'open match as player B: rr:match_pending');
  perform public.rr_finish_online(f, mid, 0, '[]', 'a_won', array[0, 0], null, null, null, null);

  -- The host has started something else in the meantime.
  insert into public.matches (id, player_a, bot_level, bot_profile, seed, engine_version, setup)
  values ('10000000-0000-0000-0000-0000000000b3', s, 'easy', 'goblin-gustav', 1, 5, '{}');
  perform tests.throws_rr(format(call, f, 'FFFFFFFF', 5), 'opponent_busy', 'the host is in a match: rr:opponent_busy');
  update public.matches set result = 'abandoned', finished_at = now() where id = '10000000-0000-0000-0000-0000000000b3';
  perform tests.lives(format(call, h, 'FFFFFFFF', 5), 'anybody with a name accepts a link');
  perform tests.take_messages();
end;
$$;

-- ---- A bot match withdraws the invitation and leaves the queue ----------------------
do $$
declare
  h constant uuid := '00000000-0000-0000-0000-0000000000b1';
  f constant uuid := '00000000-0000-0000-0000-0000000000b2';
begin
  perform public.rr_finish_online(h, public.rr_open_online_match_id(h), 0, '[]', 'draw', array[0, 0], null, null, null, null);
  perform public.rr_invite_create(h, f, 'GGGGGGGG', 5, 60000);
  insert into public.match_queue values (h, 5, now(), now());
  perform tests.take_messages();
  perform public.rr_create_match(h, 'easy', 'goblin-gustav', 1, 5);
  perform tests.ok(not exists (select 1 from public.match_invites where host_id = h)
                   and not exists (select 1 from public.match_queue where user_id = h),
                   'whoever starts a bot match has no invitation and is not in the queue');
  perform tests.eq(tests.take_messages(), array['user:' || f || ' invite {}'], 'the challenged friend is told');
end;
$$;

reset role;
