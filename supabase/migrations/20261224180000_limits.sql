-- =============================================================================
-- Rumble Realms: limits against scripts and second accounts, repeatable packs
-- (SPEC 7.4, 14.2)
-- =============================================================================
--
--   * rr_finish_match: a bot match can only be reported when it has reached a
--     minimum age (rr:report_too_early; the match stays open).
--   * rr_finish_online: from a number of ranked matches of the same two
--     players per day (UTC) on, a match books no Elo and no pack.
--   * rr_friend_request: received requests have a limit of their own, so
--     nobody can fill the friends list of somebody else.
--   * rr_count_call and api_calls: calls of the Edge Function per account and
--     minute.
-- And one repair: packs remember whether they unlocked a card, so that
-- open_pack can repeat an answer that got lost on the way.
-- All numbers come in as parameters, as everywhere.
--
-- Order of delivery: this file first, then the Edge Function. The function of
-- before keeps working in between: the new parameters of rr_finish_match and
-- rr_finish_online are the last ones and have defaults that change nothing.
-- Both functions are dropped and created again, because a second version with
-- one more parameter next to the old one would make the old calls ambiguous.
-- No stored row is changed or deleted.
--
-- Rules and locks: the same as in the migrations before (security invoker,
-- empty search_path, errors as 'rr:<code>', EXECUTE for service_role only).
-- rr_count_call is called in a transaction of its own and holds no other lock.
--
-- Applied by hand (docs/DEPLOY.md). No secrets, project references or URLs.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Bot matches: minimum age
-- -----------------------------------------------------------------------------

-- ---- rr_finish_match ----------------------------------------------------------------
-- As before (online migration), with one more check: the match must have been
-- created at least p_min_age_ms ago, by the clock of the database.
drop function public.rr_finish_match(uuid, uuid, text, jsonb, integer, integer, integer, boolean);

create function public.rr_finish_match(
  p_user uuid, p_match uuid, p_result text, p_picks jsonb,
  p_elo_delta integer, p_arena integer, p_gold integer, p_with_pack boolean,
  p_min_age_ms integer default 0)
returns table (elo integer, highest_arena integer, arena_unlocked boolean, gold integer, pack_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old_arena integer;
  v_created   timestamptz;
begin
  if p_match is null or p_picks is null or jsonb_typeof(p_picks) <> 'array'
     or p_elo_delta is null or p_arena is null or p_gold is null or p_with_pack is null
     or p_min_age_ms is null or p_min_age_ms < 0
     or p_result is null or p_result not in ('a_won', 'b_won', 'draw', 'abandoned')
     or (p_result = 'abandoned'
         and (p_elo_delta <> 0 or p_arena <> 0 or p_gold <> 0 or p_with_pack))
     or (p_result <> 'abandoned'
         and (p_arena not between 1 and 5 or p_gold < 0 or (p_with_pack and p_result <> 'a_won'))) then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;

  select p.highest_arena into v_old_arena from public.profiles as p where p.id = p_user for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;

  -- The WHERE clause makes this the single point of truth: only one call can
  -- move a match out of 'pending'.
  update public.matches as m
     set result = p_result,
         picks = p_picks,
         elo_delta_a = p_elo_delta,
         finished_at = now()
   where m.id = p_match and m.player_a = p_user and m.kind = 'bot' and m.result = 'pending'
  returning m.created_at into v_created;
  if not found then
    if exists (select 1 from public.matches as m
                where m.id = p_match and m.player_a = p_user and m.kind = 'bot') then
      raise exception using errcode = 'P0001', message = 'rr:match_not_pending';
    end if;
    raise exception using errcode = 'P0001', message = 'rr:match_not_found';
  end if;

  -- Too early: the exception undoes the update, the match stays open.
  if v_created + p_min_age_ms * interval '1 millisecond' > clock_timestamp() then
    raise exception using errcode = 'P0001', message = 'rr:report_too_early';
  end if;

  pack_id := null;
  if p_result = 'abandoned' then
    select p.elo, p.highest_arena, p.gold
      into elo, highest_arena, gold
      from public.profiles as p
     where p.id = p_user;
    arena_unlocked := false;
    return next;
    return;
  end if;

  update public.profiles as p
     set elo = greatest(0, p.elo + p_elo_delta),
         games_played = p.games_played + 1,
         highest_arena = greatest(p.highest_arena, p_arena),
         gold = p.gold + p_gold
   where p.id = p_user
  returning p.elo, p.highest_arena, p.gold into elo, highest_arena, gold;
  arena_unlocked := highest_arena > v_old_arena;

  if p_with_pack then
    insert into public.packs as k (user_id, kind, match_id)
    values (p_user, 'match', p_match)
    returning k.id into pack_id;
  end if;
  return next;
end;
$$;

comment on function public.rr_finish_match(uuid, uuid, text, jsonb, integer, integer, integer, boolean, integer) is
  'report_match: books a pending bot match exactly once (Elo, games, arena, gold, reward pack); abandoned changes only the match. Errors rr:match_not_found | match_not_pending | report_too_early | not_found | bad_request.';

-- -----------------------------------------------------------------------------
-- 2. Matches between humans: ranked matches of the same two players per day
-- -----------------------------------------------------------------------------

create index matches_ranked_pair_idx
  on public.matches (least(player_a, player_b), greatest(player_a, player_b), finished_at)
  where kind = 'ranked';

-- ---- rr_finish_online ---------------------------------------------------------------
-- As before (online migration), with one more rule: if the two players have
-- finished p_pair_limit ranked matches today (UTC) already, this one books no
-- Elo, arena or pack; games played and gold are booked as given. The bookings
-- say so ("pairLimit"). NULL = no limit.
drop function public.rr_finish_online(uuid, uuid, integer, jsonb, text, integer[], integer[], integer[], integer[], boolean[]);

create function public.rr_finish_online(
  p_user uuid, p_match uuid, p_expected integer, p_picks jsonb, p_result text, p_missed integer[],
  p_elo_deltas integer[], p_arenas integer[], p_golds integer[], p_packs boolean[],
  p_pair_limit integer default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_match     public.matches;
  v_seen      integer;
  v_players   uuid[];
  v_books     boolean;
  v_limited   boolean := false;
  v_bookings  jsonb[] := array[null, null]::jsonb[];
  v_old_arena integer;
  v_new_arena integer;
  v_pack      uuid;
  v_row       jsonb;
begin
  -- The players of a match never change, so they can be read before the locks.
  select array[m.player_a, m.player_b] into v_players
    from public.matches as m
   where m.id = p_match and m.kind <> 'bot' and p_user in (m.player_a, m.player_b);
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:match_not_found';
  end if;
  perform 1
     from public.profiles as p
    where p.id = any (v_players)
    order by p.id
      for update;
  select m.* into v_match from public.matches as m where m.id = p_match for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:match_not_found';
  end if;
  if v_match.result <> 'pending' then
    raise exception using errcode = 'P0001', message = 'rr:match_not_pending';
  end if;
  v_seen := jsonb_array_length(v_match.picks);
  if p_expected is distinct from v_seen then
    raise exception using errcode = 'P0001', message = 'rr:stale';
  end if;

  if p_result is null or p_result not in ('a_won', 'b_won', 'draw', 'abandoned')
     or p_missed is null or cardinality(p_missed) <> 2
     or p_missed[1] is null or p_missed[1] < 0 or p_missed[2] is null or p_missed[2] < 0
     or p_picks is null or jsonb_typeof(p_picks) <> 'array' or p_pair_limit < 0 then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;
  -- The picks made so far are fixed: p_picks may only add to them.
  if (select coalesce(jsonb_agg(e.pick order by e.nr), '[]'::jsonb)
        from jsonb_array_elements(p_picks) with ordinality as e (pick, nr)
       where e.nr <= v_seen) <> v_match.picks
     or exists (select 1 from jsonb_array_elements(p_picks) as e (pick)
                 where e.pick::text !~ '^[0-9]{1,9}$') then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;

  v_books := v_match.kind = 'ranked' and p_result <> 'abandoned';
  if v_books then
    if p_elo_deltas is null or cardinality(p_elo_deltas) <> 2 or array_position(p_elo_deltas, null) is not null
       or p_arenas is null or cardinality(p_arenas) <> 2 or array_position(p_arenas, null) is not null
       or p_golds is null or cardinality(p_golds) <> 2 or array_position(p_golds, null) is not null
       or p_packs is null or cardinality(p_packs) <> 2 or array_position(p_packs, null) is not null then
      raise exception using errcode = 'P0001', message = 'rr:bad_request';
    end if;
    if p_arenas[1] not between 1 and 5 or p_arenas[2] not between 1 and 5
       or p_golds[1] < 0 or p_golds[2] < 0
       or (p_packs[1] and p_result <> 'a_won') or (p_packs[2] and p_result <> 'b_won') then
      raise exception using errcode = 'P0001', message = 'rr:bad_request';
    end if;
    -- Both profiles are locked, so no other match of these two is booked meanwhile.
    v_limited := p_pair_limit is not null and p_pair_limit <= (
      select count(*)
        from public.matches as m
       where m.kind = 'ranked'
         and m.result in ('a_won', 'b_won', 'draw')
         and least(m.player_a, m.player_b) = least(v_players[1], v_players[2])
         and greatest(m.player_a, m.player_b) = greatest(v_players[1], v_players[2])
         and m.finished_at >= date_trunc('day', clock_timestamp(), 'UTC'));
    if v_limited then
      p_elo_deltas := array[0, 0];
      p_arenas := array[1, 1];
      p_packs := array[false, false];
    end if;
    for v_side in 1 .. 2 loop
      select p.highest_arena into v_old_arena from public.profiles as p where p.id = v_players[v_side];
      update public.profiles as p
         set elo = greatest(0, p.elo + p_elo_deltas[v_side]),
             games_played = p.games_played + 1,
             highest_arena = greatest(p.highest_arena, p_arenas[v_side]),
             gold = p.gold + p_golds[v_side]
       where p.id = v_players[v_side]
      returning p.highest_arena into v_new_arena;
      v_pack := null;
      if p_packs[v_side] then
        insert into public.packs as k (user_id, kind, match_id)
        values (v_players[v_side], 'match', p_match)
        returning k.id into v_pack;
      end if;
      v_bookings[v_side] := jsonb_build_object(
        'eloDelta', p_elo_deltas[v_side],
        'gold', p_golds[v_side],
        'arenaUnlocked', v_new_arena > v_old_arena,
        'packId', v_pack,
        'pairLimit', v_limited);
    end loop;
  elsif p_elo_deltas is not null or p_arenas is not null or p_golds is not null or p_packs is not null then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;

  update public.matches as m
     set result = p_result,
         picks = p_picks,
         missed_a = p_missed[1],
         missed_b = p_missed[2],
         deadline_at = null,
         elo_delta_a = case when v_books then p_elo_deltas[1] end,
         elo_delta_b = case when v_books then p_elo_deltas[2] end,
         booking_a = v_bookings[1],
         booking_b = v_bookings[2],
         finished_at = clock_timestamp()
   where m.id = p_match;

  v_row := public.rr_online_match(p_user, p_match);
  perform public.rr_send_state(v_row);
  return v_row;
end;
$$;

comment on function public.rr_finish_online(uuid, uuid, integer, jsonb, text, integer[], integer[], integer[], integer[], boolean[], integer) is
  'Ends a match between humans once and books both sides of a ranked one, without Elo and pack from p_pair_limit matches of the pair per day on. Errors rr:match_not_found | match_not_pending | stale | bad_request.';

comment on column public.matches.booking_a is
  'What a ranked match booked for player_a: {"eloDelta", "gold", "arenaUnlocked", "packId", "pairLimit"} (pairLimit is missing in older rows). NULL until booked.';

-- -----------------------------------------------------------------------------
-- 3. Friends: received requests have their own limit
-- -----------------------------------------------------------------------------

-- ---- rr_friend_request ------------------------------------------------------
-- As before (friends migration), with other limits. A new row needs fewer
-- than p_max_rows friends plus sent requests for both players, and fewer than
-- p_max_rows open requests to the other player. Accepting is always possible.
create or replace function public.rr_friend_request(p_user uuid, p_username text, p_max_rows integer)
returns table (friend_id uuid, username text, elo integer, highest_arena integer, status text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_own    text;
  v_target uuid;
  v_from   uuid;
  v_status text;
begin
  if p_username is null or p_max_rows is null or p_max_rows < 0 then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;

  select p.username::text into v_own from public.profiles as p where p.id = p_user;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;
  if v_own is null then
    raise exception using errcode = 'P0001', message = 'rr:username_missing';
  end if;

  -- Only a name of the valid format can belong to a player; that also keeps
  -- the case folding of citext to plain ASCII. The citext operator is named
  -- explicitly (empty search_path), so the lookup ignores case and can use
  -- the unique index of profiles.username.
  if p_username ~ '^[A-Za-z0-9_]{3,16}$' then
    select p.id into v_target
      from public.profiles as p
     where p.username operator(extensions.=) p_username::extensions.citext;
  end if;
  if v_target is null then
    raise exception using errcode = 'P0001', message = 'rr:player_not_found';
  end if;
  if v_target = p_user then
    raise exception using errcode = 'P0001', message = 'rr:friend_self';
  end if;

  -- Both profiles, in a fixed order (see the file comment).
  perform 1
     from public.profiles as p
    where p.id in (p_user, v_target)
    order by p.id
      for update;

  -- Read again under the lock: the other player may have been renamed or
  -- deleted in the meantime.
  select p.id, p.username::text, p.elo, p.highest_arena
    into friend_id, username, elo, highest_arena
    from public.profiles as p
   where p.id = v_target
     and p.username operator(extensions.=) p_username::extensions.citext;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:player_not_found';
  end if;
  perform 1 from public.profiles as p where p.id = p_user;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;

  select f.user_id, f.status
    into v_from, v_status
    from public.friendships as f
   where (f.user_id = p_user and f.friend_id = v_target)
      or (f.user_id = v_target and f.friend_id = p_user);
  if found then
    if v_status = 'accepted' then
      raise exception using errcode = 'P0001', message = 'rr:already_friends';
    end if;
    if v_from = p_user then
      raise exception using errcode = 'P0001', message = 'rr:request_pending';
    end if;
    -- The other player asked first: this request accepts his.
    update public.friendships as f
       set status = 'accepted'
     where f.user_id = v_target and f.friend_id = p_user;
    status := 'accepted';
    return next;
    return;
  end if;

  -- Friends plus sent requests of each of the two; then the open requests the
  -- other player has received, which do not count for his own limit.
  if (select count(*) from public.friendships as f
       where f.user_id = p_user or (f.friend_id = p_user and f.status = 'accepted')) >= p_max_rows
     or (select count(*) from public.friendships as f
          where f.user_id = v_target or (f.friend_id = v_target and f.status = 'accepted')) >= p_max_rows
     or (select count(*) from public.friendships as f
          where f.friend_id = v_target and f.status = 'pending') >= p_max_rows then
    raise exception using errcode = 'P0001', message = 'rr:friend_limit';
  end if;

  insert into public.friendships (user_id, friend_id, status)
  values (p_user, v_target, 'pending');
  status := 'pending';
  return next;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Calls per account and minute
-- -----------------------------------------------------------------------------

-- One row per account, overwritten in the next minute, so old counters never
-- pile up. UNLOGGED: written with every call, but losing the counters in a
-- crash does no harm, and no call has to wait for the disk.
create unlogged table public.api_calls (
  user_id uuid        primary key references public.profiles (id) on delete cascade,
  -- Start of the minute that is counted.
  minute  timestamptz not null,
  calls   integer     not null
) with (fillfactor = 50);

comment on table public.api_calls is
  'Calls of the Edge Function in the last active minute of each account. Server only: clients cannot read it.';

revoke all on table public.api_calls from public, anon, authenticated;
grant select, insert, update, delete on table public.api_calls to service_role;
-- No policy on purpose: nobody but the server reads it.
alter table public.api_calls enable row level security;

-- ---- rr_count_call ------------------------------------------------------------------
-- Counts one call; false if it is more than number p_limit of this minute. An
-- account without a profile has no counter (true): every action refuses it.
create function public.rr_count_call(p_user uuid, p_limit integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_calls integer;
begin
  insert into public.api_calls as c (user_id, minute, calls)
  select p.id, date_trunc('minute', clock_timestamp()), 1
    from public.profiles as p
   where p.id = p_user
  on conflict (user_id) do update
     set calls = case when c.minute = excluded.minute then c.calls + 1 else 1 end,
         minute = excluded.minute
  returning c.calls into v_calls;
  return v_calls is null or v_calls <= p_limit;
end;
$$;

comment on function public.rr_count_call(uuid, integer) is
  'Counts one call of the Edge Function for this account; false above p_limit calls in this minute.';

-- -----------------------------------------------------------------------------
-- 5. Packs: the answer of open_pack can be repeated
-- -----------------------------------------------------------------------------
alter table public.packs add column card_unlocked boolean;

comment on column public.packs.card_unlocked is
  'Whether opening the pack unlocked its card. NULL while unopened and for packs opened before this column existed.';

-- ---- rr_open_pack -----------------------------------------------------------
-- As before (initial migration), but it also stores card_unlocked.
create or replace function public.rr_open_pack(p_user uuid, p_pack uuid, p_contents jsonb)
returns table (card_unlocked boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_kind       text;
  v_amount_key text;
  v_number     numeric;
  v_amount     integer;
  v_card       text;
  v_contents   jsonb;
begin
  -- Checked step by step (SQL does not promise to evaluate OR from left to
  -- right, and jsonb_object_keys fails on anything but an object).
  if jsonb_typeof(p_contents) is distinct from 'object' then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;
  v_kind := p_contents ->> 'kind';
  v_amount_key := case v_kind when 'cards' then 'copies' when 'gold' then 'gold' when 'jokers' then 'jokers' end;
  if v_amount_key is null then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;
  if (select array_agg(k.key order by k.key) from jsonb_object_keys(p_contents) as k (key))
       is distinct from (case v_kind
                           when 'cards' then array['card', 'copies', 'kind']
                           else array[v_amount_key, 'kind'] end)
     or jsonb_typeof(p_contents -> v_amount_key) is distinct from 'number'
     or (v_kind = 'cards' and jsonb_typeof(p_contents -> 'card') is distinct from 'string') then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;
  v_number := (p_contents ->> v_amount_key)::numeric;
  if v_number <> trunc(v_number) or v_number not between 1 and 2147483647 then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;
  v_amount := v_number::integer;
  v_card := p_contents ->> 'card';
  v_contents := case v_kind
                  when 'cards' then jsonb_build_object('kind', v_kind, 'card', v_card, 'copies', v_amount)
                  else jsonb_build_object('kind', v_kind, v_amount_key, v_amount) end;

  perform 1 from public.profiles as p where p.id = p_user for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;

  -- Only one call can move a pack from unopened to opened.
  update public.packs as k
     set opened = true,
         contents = v_contents
   where k.id = p_pack and k.user_id = p_user and not k.opened;
  if not found then
    if exists (select 1 from public.packs as k where k.id = p_pack and k.user_id = p_user) then
      raise exception using errcode = 'P0001', message = 'rr:pack_already_opened';
    end if;
    raise exception using errcode = 'P0001', message = 'rr:pack_not_found';
  end if;

  card_unlocked := false;
  if v_kind = 'cards' then
    update public.player_cards as c
       set copies = c.copies + v_amount
     where c.user_id = p_user and c.card_id = v_card;
    if not found then
      begin
        insert into public.player_cards (user_id, card_id, level, copies)
        values (p_user, v_card, 1, v_amount);
      exception
        when check_violation then
          raise exception using errcode = 'P0001', message = 'rr:bad_request';
      end;
      card_unlocked := true;
    end if;
  elsif v_kind = 'gold' then
    update public.profiles as p set gold = p.gold + v_amount where p.id = p_user;
  else
    update public.profiles as p set jokers = p.jokers + v_amount where p.id = p_user;
  end if;
  update public.packs as k
     set card_unlocked = rr_open_pack.card_unlocked
   where k.id = p_pack;
  return next;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Privileges of the functions
-- -----------------------------------------------------------------------------
-- Only the Edge Function (service_role) may call them. rr_friend_request
-- and rr_open_pack keep the privileges they have.
revoke all on function
  public.rr_finish_match(uuid, uuid, text, jsonb, integer, integer, integer, boolean, integer),
  public.rr_finish_online(uuid, uuid, integer, jsonb, text, integer[], integer[], integer[], integer[], boolean[], integer),
  public.rr_count_call(uuid, integer)
  from public, anon, authenticated;

grant execute on function
  public.rr_finish_match(uuid, uuid, text, jsonb, integer, integer, integer, boolean, integer),
  public.rr_finish_online(uuid, uuid, integer, jsonb, text, integer[], integer[], integer[], integer[], boolean[], integer),
  public.rr_count_call(uuid, integer)
  to service_role;
