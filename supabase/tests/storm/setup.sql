-- =============================================================================
-- TEST HELPER ONLY. Concurrency test of the online functions: several sessions
-- call random functions for the same few players at the same time (run_local.sh
-- starts them), check.sql looks at the result.
--
-- After every step the worker checks what other sessions can see: nobody ever
-- has two open matches, whatever the kind and side.
-- =============================================================================

-- Nobody from the tests before may be found in the queue.
delete from public.match_queue;
delete from public.match_invites;

create table tests.storm_log (
  worker integer not null,
  action text not null,
  -- 'ok', 'rr:<code>', or the SQLSTATE and message of any other error.
  outcome text not null
);

insert into auth.users (id)
select ('00000000-0000-0000-0000-00000000050' || i)::uuid from generate_series(1, 6) as i;
update public.profiles set username = 'Storm_' || right(id::text, 1)
 where id::text like '00000000-0000-0000-0000-00000000050_';
-- Everybody is a friend of everybody.
insert into public.friendships (user_id, friend_id, status)
select a.id, b.id, 'accepted'
  from public.profiles as a join public.profiles as b on a.id < b.id
 where a.username::text like 'Storm\__' and b.username::text like 'Storm\__';

create procedure tests.storm(p_worker integer, p_rounds integer)
language plpgsql
as $$
declare
  codes  constant text[] := array['STORMAAA', 'STORMBBB', 'STORMCCC', 'STORMDDD'];
  me     uuid;
  other  uuid;
  act    integer;
  what   text;
  res    text;
  m      jsonb;
begin
  perform setseed(p_worker / 100.0);
  for i in 1 .. p_rounds loop
    me := ('00000000-0000-0000-0000-00000000050' || (1 + floor(random() * 6)))::uuid;
    other := ('00000000-0000-0000-0000-00000000050' || (1 + floor(random() * 6)))::uuid;
    act := floor(random() * 15);
    res := 'ok';
    begin
      case
        when act <= 1 then
          what := 'queue_poll';
          perform public.rr_queue_poll(me, 100, 50, 5000, 7000, i, 5, 25000);
        when act = 2 then
          what := 'queue_leave';
          perform public.rr_queue_leave(me);
        when act = 3 then
          what := 'invite_create';
          perform public.rr_invite_create(me, case when random() < 0.7 and me <> other then other end,
                                          codes[1 + floor(random() * 4)], 5, 60000);
        when act = 4 or act between 10 and 12 then
          -- Mostly one he may accept, so that several race for the same one.
          what := 'invite_accept';
          perform public.rr_invite_accept(me, coalesce(
            (select x.code from public.match_invites as x
              where x.host_id <> me and coalesce(x.to_id, me) = me limit 1),
            codes[1 + floor(random() * 4)]), i, 5, 25000);
        when act = 5 then
          what := 'invite_cancel';
          perform public.rr_invite_cancel(me, (select x.id from public.match_invites as x
                                                where me in (x.host_id, x.to_id) limit 1));
        when act = 6 then
          what := 'bot_match';
          perform public.rr_create_match(me, 'easy', 'goblin-gustav', i, 5);
        when act = 7 or act >= 13 then
          -- Ends whatever is open, the bot match or the online match.
          what := 'finish';
          m := public.rr_open_online_match(me);
          if m is null then
            perform public.rr_finish_match(me, (select x.id from public.matches as x
                                                 where x.player_a = me and x.result = 'pending' and x.kind = 'bot'),
                                           'draw', '[]', 0, 1, 1, false);
          elsif m ->> 'kind' = 'ranked' then
            perform public.rr_finish_online(me, (m ->> 'id')::uuid, jsonb_array_length(m -> 'picks'), m -> 'picks',
                                            'a_won', array[0, 0], array[5, -5], array[1, 1], array[0, 1], array[true, false]);
          else
            perform public.rr_finish_online(me, (m ->> 'id')::uuid, jsonb_array_length(m -> 'picks'), m -> 'picks',
                                            'b_won', array[0, 0], null, null, null, null);
          end if;
        when act = 8 then
          what := 'pick';
          m := public.rr_open_online_match(me);
          perform public.rr_append_pick(me, (m ->> 'id')::uuid, jsonb_array_length(m -> 'picks'), 1, array[0, 0], null, 17000);
        else
          what := 'friend_remove_and_back';
          perform public.rr_friend_remove(me, other);
          insert into public.friendships (user_id, friend_id, status) values (me, other, 'accepted');
      end case;
    exception
      when others then
        res := case when sqlstate = 'P0001' then sqlerrm else sqlstate || ' ' || sqlerrm end;
    end;
    insert into tests.storm_log values (p_worker, what, res);
    commit;
    if exists (select 1 from (select player_a as who from public.matches where result = 'pending'
                              union all
                              select player_b from public.matches where result = 'pending' and player_b is not null) as x
                group by x.who having count(*) > 1) then
      insert into tests.storm_log values (p_worker, what, 'TWO OPEN MATCHES');
    end if;
    commit;
  end loop;
end;
$$;
grant select, insert on tests.storm_log to service_role;
grant execute on procedure tests.storm(integer, integer) to service_role;
