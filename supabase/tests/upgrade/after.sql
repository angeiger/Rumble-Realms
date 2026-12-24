-- =============================================================================
-- TEST HELPER ONLY. After the online migration on the data of before.sql:
-- nothing stored has changed, running bot matches go on, online matches work.
-- =============================================================================

do $$
declare
  cols text := (select string_agg(quote_ident(attname), ', ' order by attnum) from pg_attribute
                 where attrelid = 'tests.old_matches'::regclass and attnum > 0);
  n bigint;
begin
  perform tests.eq((select count(*) from public.matches), 6::bigint, 'upgrade: all six matches are still there');
  execute format('select count(*) from (select %1$s from public.matches except select %1$s from tests.old_matches) as x', cols)
    into n;
  perform tests.eq(n, 0::bigint, 'upgrade: every old column of matches is unchanged');
  perform tests.ok(
    (select bool_and(kind = 'bot' and setup_b is null and missed_a = 0 and missed_b = 0 and draft_at is null
                     and deadline_at is null and booking_a is null and booking_b is null) from public.matches),
    'upgrade: every old match is a bot match with the defaults');
  perform tests.ok(not exists (select * from public.profiles except select * from tests.old_profiles)
                   and not exists (select id, user_id, kind, match_id, opened, contents, created_at from public.packs
                                   except select * from tests.old_packs)
                   and not exists (select from public.packs where card_unlocked is not null)
                   and not exists (select * from public.friendships except select * from tests.old_friendships)
                   and (select count(*) from public.packs) = (select count(*) from tests.old_packs)
                   and (select count(*) from public.profiles) = 3,
                   'upgrade: profiles, packs and friendships are unchanged');
  perform tests.eq((select count(*) from pg_constraint
                     where conrelid = 'public.matches'::regclass and contype = 'c' and not convalidated),
                   0::bigint, 'upgrade: all checks hold for the old rows');
end;
$$;

set role service_role;
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-0000000000a1';
  b constant uuid := '00000000-0000-0000-0000-0000000000a2';
  r record;
  mid uuid;
begin
  -- Running bot matches count as open and are reported as before.
  perform tests.throws_rr(format('select * from public.rr_invite_create(%L, %L, ''OLDCODE2'', 5, 60000)', a, b),
                          'match_pending', 'upgrade: the running bot match blocks an invitation');
  select * into r from public.rr_finish_match(a, (select id from public.matches where player_a = a and result = 'pending'),
                                              'a_won', '[1, 1]', 15, 1, 0, true);
  perform tests.ok(r.pack_id is not null and r.elo = 1015, 'upgrade: a running bot match is booked as before');
  perform tests.lives(format('select * from public.rr_invite_create(%L, %L, ''OLDCODE2'', 5, 60000)', a, b),
                      'upgrade: then the player can challenge his friend');
  perform tests.throws_rr(format('select public.rr_invite_accept(%L, ''OLDCODE2'', 1, 5, 25000)', b),
                          'match_pending', 'upgrade: who still has a bot match cannot accept');
  perform public.rr_finish_match(b, (select id from public.matches where player_a = b and result = 'pending'),
                                 'b_won', '[1, 1]', -15, 1, 10, false);
  mid := public.rr_invite_accept(b, 'OLDCODE2', 1, 5, 25000);
  perform tests.eq(public.rr_append_pick(b, mid, 0, 1, array[0, 0], null, 17000) -> 'picks', '[1]'::jsonb,
                   'upgrade: old players play against each other');
end;
$$;
reset role;
