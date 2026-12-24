-- =============================================================================
-- TEST HELPER ONLY. Result of the concurrency test (setup.sql).
-- =============================================================================
do $$
declare
  odd text := (select string_agg(distinct action || ': ' || outcome, E'\n') from tests.storm_log
                where outcome <> 'ok' and outcome not like 'rr:%');
  ranked bigint := (select count(*) from public.matches as m join public.profiles as p on p.id = m.player_a
                     where p.username::text like 'Storm\__' and m.kind = 'ranked' and m.result <> 'pending');
  bots bigint := (select count(*) from public.matches as m join public.profiles as p on p.id = m.player_a
                   where p.username::text like 'Storm\__' and m.kind = 'bot' and m.result <> 'pending');
  silent text := (select string_agg(a, ', ') from unnest(array['queue_poll', 'queue_leave', 'invite_create', 'invite_accept',
                    'invite_cancel', 'bot_match', 'finish', 'pick', 'friend_remove_and_back']) as a
                   where not exists (select 1 from tests.storm_log as l where l.action = a and l.outcome = 'ok'));
begin
  perform tests.eq(odd, null::text, 'storm: no deadlock, no second open match, no unexpected error');
  perform tests.eq(silent, null::text, 'storm: every action succeeded at least once');
  perform tests.ok(ranked > 0, 'storm: ranked matches were played');
  perform tests.eq((select sum(games_played) from public.profiles where username::text like 'Storm\__'),
                   2 * ranked + bots, 'storm: every ranked match counts once for both sides, every bot match once');
  perform tests.eq((select count(*) from public.packs as k join public.matches as m on m.id = k.match_id
                     where m.kind = 'ranked' and m.engine_version = 5 and m.booking_a ->> 'eloDelta' = '5'),
                   ranked, 'storm: one pack per ranked match');
  perform tests.ok(not exists (
      select 1 from public.matches as m join public.match_queue as q on q.user_id in (m.player_a, m.player_b)
       where m.result = 'pending' and q.user_id::text like '%50_'),
    'storm: nobody in a match is in the queue');
  perform tests.ok(not exists (
      select 1 from public.matches as m join public.match_invites as i on i.host_id in (m.player_a, m.player_b)
       where m.result = 'pending' and i.host_id::text like '%50_'),
    'storm: nobody in a match has an open invitation');
end;
$$;
