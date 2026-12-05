-- =============================================================================
-- Rumble Realms: friends (SPEC 10, D-094, milestone M5a)
-- =============================================================================
--
-- Adds the write functions of the friend actions friend_request,
-- friend_respond and friend_remove. Everything they work on exists since the
-- initial schema and stays as it is:
--   * table friendships (one row per pair, user_id = requester, status
--     pending | accepted) with the unique index friendships_pair_key on the
--     unordered pair and the index friendships_friend_idx on friend_id,
--   * its read policy "friendships: both sides read" (both players read the
--     row, nobody else),
--   * the view public_profiles (id, username, elo, highest_arena of every
--     player) for signed-in players, and profiles_elo_idx for the leaderboard.
-- The reads of the app need no new index: the own rows of friendships
-- (user_id = me or friend_id = me) use the primary key and
-- friendships_friend_idx, the leaderboard (order by elo desc) and the rank
-- (count of players with elo > mine) use profiles_elo_idx.
--
-- Rules: the same as for the write functions of the initial schema
-- (section 7 there): security invoker, empty search_path, errors as SQLSTATE
-- P0001 with message 'rr:<code>', no balance values in here (the limit comes
-- in as a parameter), EXECUTE for service_role only.
--
-- Locks: a friend action touches two players. Each function first locks the
-- profile rows of BOTH players, in the order of their ids. Two calls on the
-- same pair (A asks B while B asks A, a double click, an answer while the
-- request is withdrawn) therefore run one after the other and cannot
-- deadlock each other; neither can two requests that count the rows of the
-- same player against the limit. The functions of the initial schema lock
-- only the caller's own profile and never wait for a second one, so they
-- cannot form a cycle with these either.
--
-- Applied by hand (docs/DEPLOY.md). No secrets, project references or URLs.
-- =============================================================================

-- ---- rr_friend_request ------------------------------------------------------
-- Friend request from p_user to the player named p_username (ignoring case;
-- players without a name cannot be found). If that player has an open
-- request to p_user, it is accepted instead. A new row needs fewer than
-- p_max_rows rows (both directions, both states) for both players.
-- Returns the other player's public fields and the state of the row.
create function public.rr_friend_request(p_user uuid, p_username text, p_max_rows integer)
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

  if (select count(*) from public.friendships as f
       where f.user_id = p_user or f.friend_id = p_user) >= p_max_rows
     or (select count(*) from public.friendships as f
          where f.user_id = v_target or f.friend_id = v_target) >= p_max_rows then
    raise exception using errcode = 'P0001', message = 'rr:friend_limit';
  end if;

  insert into public.friendships (user_id, friend_id, status)
  values (p_user, v_target, 'pending');
  status := 'pending';
  return next;
end;
$$;

comment on function public.rr_friend_request(uuid, text, integer) is
  'friend_request: request to the player of that name (ignoring case), or accept his open request. Errors rr:username_missing | player_not_found | friend_self | already_friends | request_pending | friend_limit | not_found | bad_request.';

-- ---- rr_friend_respond ------------------------------------------------------
-- Answers the open request of p_from to p_user: accept makes both friends,
-- decline deletes the row. Returns 'accepted' or 'declined'.
create function public.rr_friend_respond(p_user uuid, p_from uuid, p_accept boolean)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_from is null or p_accept is null then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;

  perform 1
     from public.profiles as p
    where p.id in (p_user, p_from)
    order by p.id
      for update;
  perform 1 from public.profiles as p where p.id = p_user;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;

  if p_accept then
    update public.friendships as f
       set status = 'accepted'
     where f.user_id = p_from and f.friend_id = p_user and f.status = 'pending';
  else
    delete from public.friendships as f
     where f.user_id = p_from and f.friend_id = p_user and f.status = 'pending';
  end if;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:player_not_found';
  end if;
  return case when p_accept then 'accepted' else 'declined' end;
end;
$$;

comment on function public.rr_friend_respond(uuid, uuid, boolean) is
  'friend_respond: accept or decline the open request of p_from to p_user. Errors rr:player_not_found | not_found | bad_request.';

-- ---- rr_friend_remove -------------------------------------------------------
-- Deletes the row between p_user and p_other in either direction and state:
-- remove a friend, withdraw an own request, drop a received one. Returns the
-- state the row had.
create function public.rr_friend_remove(p_user uuid, p_other uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
begin
  if p_other is null then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;

  perform 1
     from public.profiles as p
    where p.id in (p_user, p_other)
    order by p.id
      for update;
  perform 1 from public.profiles as p where p.id = p_user;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;

  delete from public.friendships as f
   where (f.user_id = p_user and f.friend_id = p_other)
      or (f.user_id = p_other and f.friend_id = p_user)
  returning f.status into v_status;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:player_not_found';
  end if;
  return v_status;
end;
$$;

comment on function public.rr_friend_remove(uuid, uuid) is
  'friend_remove: deletes the friendship or request between p_user and p_other, either direction. Errors rr:player_not_found | not_found | bad_request.';

-- ---- Privileges ---------------------------------------------------------------
-- Only the Edge Function (service_role) may call them.
revoke all on function
  public.rr_friend_request(uuid, text, integer),
  public.rr_friend_respond(uuid, uuid, boolean),
  public.rr_friend_remove(uuid, uuid)
  from public, anon, authenticated;

grant execute on function
  public.rr_friend_request(uuid, text, integer),
  public.rr_friend_respond(uuid, uuid, boolean),
  public.rr_friend_remove(uuid, uuid)
  to service_role;
