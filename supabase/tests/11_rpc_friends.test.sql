-- =============================================================================
-- rr_friend_request, rr_friend_respond, rr_friend_remove (SPEC 10, D-094).
-- Called as service_role like the Edge Function. Players:
--   F1 = ...f1 "Fiona_f1"
--   F2 = ...f2 "Felix_f2"  elo 1300, arena 4
--   F3 = ...f3 "Frida_f3"
--   F4 = ...f4  no name
--   F5 = ...f5 "Fritz_f5"
-- The limit is a parameter; small values keep the setup short.
-- =============================================================================

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000f2'),
  ('00000000-0000-0000-0000-0000000000f3'),
  ('00000000-0000-0000-0000-0000000000f4'),
  ('00000000-0000-0000-0000-0000000000f5');
update public.profiles set username = 'Fiona_f1' where id = '00000000-0000-0000-0000-0000000000f1';
update public.profiles set username = 'Felix_f2', elo = 1300, highest_arena = 4
  where id = '00000000-0000-0000-0000-0000000000f2';
update public.profiles set username = 'Frida_f3' where id = '00000000-0000-0000-0000-0000000000f3';
update public.profiles set username = 'Fritz_f5' where id = '00000000-0000-0000-0000-0000000000f5';

set role service_role;

-- ---- rr_friend_request: errors before anything is written --------------------
select tests.throws_rr($$select * from public.rr_friend_request('00000000-0000-0000-0000-0000000000f1', null, 100)$$,
                       'bad_request', 'NULL username: rr:bad_request');
select tests.throws_rr($$select * from public.rr_friend_request('00000000-0000-0000-0000-0000000000f1', 'Felix_f2', null)$$,
                       'bad_request', 'NULL p_max_rows: rr:bad_request');
select tests.throws_rr($$select * from public.rr_friend_request('00000000-0000-0000-0000-0000000000f1', 'Felix_f2', -1)$$,
                       'bad_request', 'negative p_max_rows: rr:bad_request');
select tests.throws_rr($$select * from public.rr_friend_request('00000000-0000-0000-0000-0000000000ff', 'Felix_f2', 100)$$,
                       'not_found', 'unknown player: rr:not_found');
select tests.throws_rr($$select * from public.rr_friend_request('00000000-0000-0000-0000-0000000000f4', 'Felix_f2', 100)$$,
                       'username_missing', 'caller without a name: rr:username_missing');

do $$
declare
  bad text;
begin
  foreach bad in array array['Nobody_x', '', 'Fe', 'Felix_f2 ', ' Felix_f2', 'Felix_%', '%', 'Felix\_f2',
                             'Felix_f2Felix_f2X', U&'\212Aelix_f2', 'F%'] loop
    perform tests.throws_rr(
      format('select * from public.rr_friend_request(%L, %L, 100)', '00000000-0000-0000-0000-0000000000f1', bad),
      'player_not_found', format('name %L: rr:player_not_found', bad));
  end loop;
end;
$$;

select tests.throws_rr($$select * from public.rr_friend_request('00000000-0000-0000-0000-0000000000f1', 'FIONA_F1', 100)$$,
                       'friend_self', 'request to oneself (other case): rr:friend_self');

do $$
begin
  perform tests.eq((select count(*) from public.friendships
                     where '00000000-0000-0000-0000-0000000000f1' in (user_id, friend_id)),
                   0::bigint, 'the failed requests wrote nothing');
end;
$$;

-- ---- Request, request back, already friends -----------------------------------
do $$
declare
  f1 constant uuid := '00000000-0000-0000-0000-0000000000f1';
  f2 constant uuid := '00000000-0000-0000-0000-0000000000f2';
  r record;
begin
  select * into r from public.rr_friend_request(f1, 'fELIX_F2', 100);
  perform tests.ok(r.friend_id = f2 and r.username = 'Felix_f2' and r.elo = 1300
                   and r.highest_arena = 4 and r.status = 'pending',
                   'request by name ignoring case returns the public fields of F2 and pending');
  perform tests.eq((select status from public.friendships where user_id = f1 and friend_id = f2),
                   'pending', 'the row F1 -> F2 is pending');

  perform tests.throws_rr(format('select * from public.rr_friend_request(%L, %L, 100)', f1, 'Felix_f2'),
                          'request_pending', 'the same request again: rr:request_pending');

  select * into r from public.rr_friend_request(f2, 'fiona_f1', 100);
  perform tests.ok(r.friend_id = f1 and r.username = 'Fiona_f1' and r.status = 'accepted',
                   'the request back accepts the open request');
  perform tests.eq((select count(*) from public.friendships
                     where f1 in (user_id, friend_id) and f2 in (user_id, friend_id)),
                   1::bigint, 'still one row for the pair');
  perform tests.eq((select status from public.friendships where user_id = f1 and friend_id = f2),
                   'accepted', 'the row keeps the direction of the first request and is accepted');

  perform tests.throws_rr(format('select * from public.rr_friend_request(%L, %L, 100)', f1, 'Felix_f2'),
                          'already_friends', 'F1 asks his friend again: rr:already_friends');
  perform tests.throws_rr(format('select * from public.rr_friend_request(%L, %L, 100)', f2, 'Fiona_f1'),
                          'already_friends', 'F2 asks his friend again: rr:already_friends');
  -- The limit does not matter for these answers.
  perform tests.throws_rr(format('select * from public.rr_friend_request(%L, %L, 0)', f2, 'Fiona_f1'),
                          'already_friends', 'already_friends comes before friend_limit');
end;
$$;

-- ---- rr_friend_respond -----------------------------------------------------------
do $$
declare
  f1 constant uuid := '00000000-0000-0000-0000-0000000000f1';
  f2 constant uuid := '00000000-0000-0000-0000-0000000000f2';
  f3 constant uuid := '00000000-0000-0000-0000-0000000000f3';
  r record;
begin
  perform tests.throws_rr(format('select public.rr_friend_respond(%L, null, true)', f1),
                          'bad_request', 'respond: NULL p_from: rr:bad_request');
  perform tests.throws_rr(format('select public.rr_friend_respond(%L, %L, null)', f1, f3),
                          'bad_request', 'respond: NULL p_accept: rr:bad_request');
  perform tests.throws_rr(format('select public.rr_friend_respond(%L, %L, true)',
                                 '00000000-0000-0000-0000-0000000000ff', f3),
                          'not_found', 'respond: unknown player: rr:not_found');

  select * into r from public.rr_friend_request(f3, 'Fiona_f1', 100);
  perform tests.eq(r.status, 'pending', 'F3 asks F1');

  perform tests.throws_rr(format('select public.rr_friend_respond(%L, %L, true)', f3, f1),
                          'player_not_found', 'the sender cannot accept his own request');
  perform tests.throws_rr(format('select public.rr_friend_respond(%L, %L, true)', f2, f3),
                          'player_not_found', 'a stranger has no request to answer');
  perform tests.throws_rr(format('select public.rr_friend_respond(%L, %L, false)', f1, f2),
                          'player_not_found', 'an accepted friendship is no open request');
  perform tests.throws_rr(format('select public.rr_friend_respond(%L, %L, true)', f1, f1),
                          'player_not_found', 'no request from oneself');

  perform tests.eq(public.rr_friend_respond(f1, f3, false), 'declined', 'F1 declines F3');
  perform tests.eq((select count(*) from public.friendships
                     where f3 in (user_id, friend_id)), 0::bigint, 'the declined request is gone');
  perform tests.throws_rr(format('select public.rr_friend_respond(%L, %L, true)', f1, f3),
                          'player_not_found', 'a declined request cannot be accepted any more');

  select * into r from public.rr_friend_request(f3, 'Fiona_f1', 100);
  perform tests.eq(r.status, 'pending', 'after a decline F3 can ask again');
  perform tests.eq(public.rr_friend_respond(f1, f3, true), 'accepted', 'F1 accepts F3');
  perform tests.eq((select status from public.friendships where user_id = f3 and friend_id = f1),
                   'accepted', 'the row F3 -> F1 is accepted');
  perform tests.throws_rr(format('select public.rr_friend_respond(%L, %L, true)', f1, f3),
                          'player_not_found', 'an answered request cannot be answered again');
end;
$$;

-- ---- rr_friend_remove -------------------------------------------------------------
do $$
declare
  f1 constant uuid := '00000000-0000-0000-0000-0000000000f1';
  f2 constant uuid := '00000000-0000-0000-0000-0000000000f2';
  f5 constant uuid := '00000000-0000-0000-0000-0000000000f5';
begin
  perform tests.throws_rr(format('select public.rr_friend_remove(%L, null)', f1),
                          'bad_request', 'remove: NULL p_other: rr:bad_request');
  perform tests.throws_rr(format('select public.rr_friend_remove(%L, %L)',
                                 '00000000-0000-0000-0000-0000000000ff', f1),
                          'not_found', 'remove: unknown player: rr:not_found');
  perform tests.throws_rr(format('select public.rr_friend_remove(%L, %L)', f1, f5),
                          'player_not_found', 'remove: no row: rr:player_not_found');
  perform tests.throws_rr(format('select public.rr_friend_remove(%L, %L)', f1, f1),
                          'player_not_found', 'remove: oneself: rr:player_not_found');

  -- F2 did not ask, but removes the friendship F1 -> F2.
  perform tests.eq(public.rr_friend_remove(f2, f1), 'accepted', 'F2 removes his friend F1');
  perform tests.throws_rr(format('select public.rr_friend_remove(%L, %L)', f1, f2),
                          'player_not_found', 'the friendship is gone for F1 as well');

  perform public.rr_friend_request(f5, 'Fiona_f1', 100);
  perform tests.eq(public.rr_friend_remove(f5, f1), 'pending', 'F5 withdraws his request');
  perform public.rr_friend_request(f5, 'Fiona_f1', 100);
  perform tests.eq(public.rr_friend_remove(f1, f5), 'pending', 'F1 drops the request she received');
  perform tests.eq((select count(*) from public.friendships where f5 in (user_id, friend_id)),
                   0::bigint, 'F5 has no rows left');
end;
$$;

-- ---- Limit: friends plus sent requests of both players; received ones apart -----------
-- Now: F3 -> F1 accepted. F1 has 1 row, F3 has 1, F2 and F5 have none.
do $$
declare
  f3 constant uuid := '00000000-0000-0000-0000-0000000000f3';
  f5 constant uuid := '00000000-0000-0000-0000-0000000000f5';
  r record;
begin
  perform tests.throws_rr(format('select * from public.rr_friend_request(%L, %L, 1)', f5, 'Fiona_f1'),
                          'friend_limit', 'the receiver is full: rr:friend_limit');
  perform tests.throws_rr(format('select * from public.rr_friend_request(%L, %L, 1)', f3, 'Fritz_f5'),
                          'friend_limit', 'the sender is full: rr:friend_limit');
  perform tests.throws_rr(format('select * from public.rr_friend_request(%L, %L, 0)', f5, 'Felix_f2'),
                          'friend_limit', 'limit 0: no new row at all');
  select * into r from public.rr_friend_request(f5, 'Frida_f3', 2);
  perform tests.eq(r.status, 'pending', 'below the limit of both: the request is stored');
  perform tests.throws_rr(format('select * from public.rr_friend_request(%L, %L, 1)', f5, 'Felix_f2'),
                          'friend_limit', 'an own open request counts as well');
  -- Accepting an open request adds no row, so the limit does not apply.
  select * into r from public.rr_friend_request(f3, 'fritz_F5', 0);
  perform tests.eq(r.status, 'accepted', 'the request back is accepted even at the limit');
  perform tests.eq((select count(*) from public.friendships where f3 in (user_id, friend_id)),
                   2::bigint, 'F3 has two rows');
end;
$$;

-- ---- A renamed player is found by the new name only ----------------------------------
reset role;
update public.profiles set username = 'Felix_new' where id = '00000000-0000-0000-0000-0000000000f2';
set role service_role;
select tests.throws_rr($$select * from public.rr_friend_request('00000000-0000-0000-0000-0000000000f1', 'Felix_f2', 100)$$,
                       'player_not_found', 'the old name of a renamed player is not found');
select tests.lives($$select * from public.rr_friend_request('00000000-0000-0000-0000-0000000000f1', 'felix_NEW', 100)$$,
                   'the new name is found');
reset role;

-- ---- The name lookup uses the unique index (citext operator) ---------------------------
do $$
declare
  plan text;
begin
  set local enable_seqscan = off;
  execute $q$explain (format text)
            select p.id from public.profiles as p
             where p.username operator(extensions.=) 'felix_new'::extensions.citext$q$
    into plan;
  perform tests.ok(plan like '%profiles_username_key%',
                   'the lookup by name can use the index profiles_username_key');
  reset enable_seqscan;
end;
$$;

-- ---- Players read their rows and the names (RLS, view) ---------------------------------
-- F1: F3 -> F1 accepted, F1 -> F2 pending (F2 renamed to Felix_new).
select tests.authenticate('00000000-0000-0000-0000-0000000000f2');
set role authenticated;
do $$
begin
  perform tests.eq(
    (select count(*) from public.friendships as f
       join public.public_profiles as p on p.id = f.user_id
      where f.friend_id = '00000000-0000-0000-0000-0000000000f2' and p.username = 'Fiona_f1'),
    1::bigint, 'F2 reads the request he received and the name of its sender');
end;
$$;
reset role;
select tests.authenticate('00000000-0000-0000-0000-0000000000f5');
set role authenticated;
do $$
begin
  perform tests.eq(
    (select array_agg(p.username::text order by p.username)
       from public.friendships as f
       join public.public_profiles as p
         on p.id = case when f.user_id = '00000000-0000-0000-0000-0000000000f5'
                        then f.friend_id else f.user_id end),
    array['Frida_f3'], 'F5 reads exactly his friendship with F3');
end;
$$;
reset role;
select tests.clear_auth();
