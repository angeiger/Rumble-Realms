-- =============================================================================
-- TEST HELPER ONLY. Data as the production database holds it before the
-- migration 20261224120000_online.sql: three players with bot matches in every
-- state, a pack and a friendship. run_local.sh loads this file after the older
-- migrations; after.sql checks the result.
-- =============================================================================

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000a3');
set role service_role;
select * from public.rr_set_username('00000000-0000-0000-0000-0000000000a1', 'Old_One', 1);
select * from public.rr_set_username('00000000-0000-0000-0000-0000000000a2', 'Old_Two', 1);
select * from public.rr_friend_request('00000000-0000-0000-0000-0000000000a1', 'Old_Two', 100);
select public.rr_friend_respond('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', true);

do $$
declare
  a constant uuid := '00000000-0000-0000-0000-0000000000a1';
  b constant uuid := '00000000-0000-0000-0000-0000000000a2';
  id uuid;
begin
  id := (select m.id from public.rr_create_match(a, 'easy', 'goblin-gustav', 1, 4) as m);
  perform public.rr_finish_match(a, id, 'a_won', '[0, 1, 2]', 20, 1, 0, true);
  id := (select m.id from public.rr_create_match(a, 'medium', 'lady-knochenkralle', 2, 4) as m);
  perform public.rr_finish_match(a, id, 'b_won', '[2]', -20, 1, 10, false);
  id := (select m.id from public.rr_create_match(a, 'hard', 'steingolem-stefan', 3, 5) as m);
  perform public.rr_finish_match(a, id, 'draw', '[]', 0, 1, 10, false);
  id := (select m.id from public.rr_create_match(b, 'master', 'drachen-dora', 4, 5) as m);
  perform public.rr_finish_match(b, id, 'abandoned', '[]', 0, 0, 0, false);
  -- One running match for each of them.
  perform public.rr_create_match(a, 'easy', 'goblin-gustav', 5, 5);
  perform public.rr_create_match(b, 'easy', 'goblin-gustav', 6, 5);
end;
$$;
reset role;

create table tests.old_matches as select * from public.matches;
create table tests.old_profiles as select * from public.profiles;
create table tests.old_packs as select * from public.packs;
create table tests.old_friendships as select * from public.friendships;
