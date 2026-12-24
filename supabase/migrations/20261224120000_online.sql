-- =============================================================================
-- Rumble Realms: matches between two humans (SPEC 8.2 / 14.3, D-093, D-099,
-- milestone M5b)
-- =============================================================================
--
-- Adds to the database, without deleting or changing any stored row:
--   * matches: kind (bot | friendly | ranked), snapshot of player B, turn
--     clock, missed picks and the booking of each side. Every existing row is
--     a bot match and stays valid with the defaults.
--   * match_invites (at most one open invitation per host) and match_queue
--     (matchmaking; not readable by clients at all).
--   * one write function rr_* per write method of the OnlineStore contract
--     (packages/shared/src/server/onlineStore.ts), and the reads that need
--     the clock of the database.
--   * the views online_matches and open_invites for the app.
--   * messages over Supabase Realtime and the policy that says who may
--     receive them.
-- rr_create_match and rr_finish_match keep their signatures; they now know
-- that a player can also have a match against a human.
--
-- Rules: the same as in the initial schema (section 7 there): security
-- invoker, empty search_path, errors as SQLSTATE P0001 with message
-- 'rr:<code>', no balance values in here (times, windows, Elo and gold come
-- in as parameters), EXECUTE for service_role only. Checks run in the order
-- in which the contract lists the errors (rr:bad_request last).
--
-- Clock: only the clock of the database counts. Times come in as
-- milliseconds from now and go out as milliseconds from now, rounded up. The
-- functions read clock_timestamp() AFTER they have their locks (now() would
-- be the start of the transaction, before any waiting); the views use
-- statement_timestamp().
--
-- One open match per player, whatever its kind and side: the unique indexes
-- cover one side each, so the rule across both sides is kept by locks. Every
-- function that creates a match holds the profile rows (FOR UPDATE) of all
-- its human players while it checks for open matches and inserts the new one.
--
-- Locks, always in this order, so that no cycle can form:
--   1. rr_queue_poll only: the advisory lock of the queue,
--   2. profile rows, two of them in the order of their ids. The one exception
--      (the opponent found in the queue) uses SKIP LOCKED and never waits,
--   3. rows of matches, match_invites, match_queue. A row of match_queue is
--      only touched under the profile lock of its player, a row of
--      match_invites under the one of its host.
-- rr_append_pick needs only the row of the match and waits for nothing else.
--
-- Realtime: messages are written in the transaction of the change, so they
-- are sent if and only if it is committed. A failure or a missing Realtime
-- never fails the change; the app also asks by itself (D-099).
-- The schema realtime belongs to the Supabase service: this file creates
-- nothing there but one policy.
--
-- Applied by hand (docs/DEPLOY.md). No secrets, project references or URLs.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. matches: columns for matches between two humans
-- -----------------------------------------------------------------------------

alter table public.matches
  add column kind        text        not null default 'bot',
  add column setup_b     jsonb,
  add column missed_a    integer     not null default 0,
  add column missed_b    integer     not null default 0,
  add column draft_at    timestamptz,
  add column deadline_at timestamptz,
  add column booking_a   jsonb,
  add column booking_b   jsonb,

  -- bot      = against a bot, played by the client and checked afterwards
  -- friendly = against a human by invitation, books nothing
  -- ranked   = against a human from the queue, books Elo and rewards
  add constraint matches_kind_valid check (kind in ('bot', 'friendly', 'ranked')),
  add constraint matches_bot_iff_no_player_b check ((kind = 'bot') = (player_b is null)),
  add constraint matches_setup_b_iff_human check ((kind = 'bot') = (setup_b is null)),
  add constraint matches_setup_b_object check (setup_b is null or jsonb_typeof(setup_b) = 'object'),
  add constraint matches_missed_nonneg check (missed_a >= 0 and missed_b >= 0),
  add constraint matches_draft_iff_human check ((kind = 'bot') = (draft_at is null)),
  -- A clock runs exactly in a pending match between humans.
  add constraint matches_deadline_iff_running
    check ((deadline_at is not null) = (kind <> 'bot' and result = 'pending')),
  -- Both sides are booked together, exactly when a ranked match has a result.
  add constraint matches_bookings_iff_ranked check (
        (booking_a is not null) = (kind = 'ranked' and result not in ('pending', 'abandoned'))
    and (booking_b is not null) = (booking_a is not null)
  ),
  add constraint matches_bookings_object check (
        (booking_a is null or jsonb_typeof(booking_a) = 'object')
    and (booking_b is null or jsonb_typeof(booking_b) = 'object')
  );

comment on column public.matches.kind is
  'bot | friendly (invitation, books nothing) | ranked (queue, Elo and rewards).';
comment on column public.matches.setup_b is
  'Snapshot of player_b at creation, same shape as setup. NULL for bot matches.';
comment on column public.matches.missed_a is
  'Missed picks in a row of player_a (matches between humans).';
comment on column public.matches.missed_b is
  'Missed picks in a row of player_b (matches between humans).';
comment on column public.matches.draft_at is
  'When the current draft becomes visible (the battle before it is shown first). NULL for bot matches.';
comment on column public.matches.deadline_at is
  'Until when the pick that is due must arrive, grace included. NULL for bot matches and finished matches.';
comment on column public.matches.booking_a is
  'What a ranked match booked for player_a: {"eloDelta", "gold", "arenaUnlocked", "packId"}. NULL until booked.';
comment on column public.matches.booking_b is
  'Like booking_a, for player_b.';

-- The counterpart of matches_one_pending_per_player for the other side (the
-- rule across both sides is kept by locks, see the file comment). Also finds
-- the open match of a player as player_b.
create unique index matches_one_pending_per_player_b
  on public.matches (player_b)
  where result = 'pending';

-- -----------------------------------------------------------------------------
-- 2. Invitations and queue
-- -----------------------------------------------------------------------------

-- match_invites: an invitation to a friendly match. Accepting, withdrawing or
-- declining deletes the row; an expired row counts as deleted and disappears
-- with the next invitation of the same host.
create table public.match_invites (
  id             uuid        primary key default gen_random_uuid(),
  -- At most one invitation per host.
  host_id        uuid        not null unique references public.profiles (id) on delete cascade,
  -- The challenged friend; NULL = a link for anybody.
  to_id          uuid        references public.profiles (id) on delete cascade,
  -- For the link /join/<code>.
  code           text        not null unique,
  engine_version integer     not null,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null,

  constraint match_invites_not_self check (to_id is null or to_id <> host_id),
  -- Format only; alphabet and length are checked in code.
  constraint match_invites_code_format check (code ~ '^[A-Z0-9]{6,16}$'),
  constraint match_invites_engine_version_positive check (engine_version >= 1)
);

create index match_invites_to_idx on public.match_invites (to_id) where to_id is not null;

comment on table public.match_invites is
  'Open invitations to friendly matches, at most one per host. Readable by the host and the challenged friend.';
comment on column public.match_invites.to_id is
  'The challenged friend; NULL = invitation link for anybody.';

-- match_queue: who is searching a ranked opponent right now.
create table public.match_queue (
  user_id        uuid        primary key references public.profiles (id) on delete cascade,
  engine_version integer     not null,
  -- Start of the search: the Elo window grows from here.
  joined_at      timestamptz not null,
  -- Last poll: who has not asked for some time is no longer waiting.
  seen_at        timestamptz not null,

  constraint match_queue_engine_version_positive check (engine_version >= 1)
);

comment on table public.match_queue is
  'Players searching a ranked opponent. Server only: clients cannot read it.';

-- Privileges and Row Level Security, as in sections 5 and 6 of the initial schema.
revoke all on table public.match_invites, public.match_queue from public, anon, authenticated;
grant select on table public.match_invites to authenticated;
grant select, insert, update, delete on table public.match_invites, public.match_queue to service_role;

alter table public.match_invites enable row level security;
-- No policy on purpose: nobody but the server reads the queue.
alter table public.match_queue enable row level security;

create policy "match_invites: host and challenged friend read"
  on public.match_invites for select to authenticated
  using ((select auth.uid()) in (host_id, to_id));

-- -----------------------------------------------------------------------------
-- 3. Views for the app (OnlineMatchViewRow, OpenInviteRow in protocol.ts)
-- -----------------------------------------------------------------------------
-- security_invoker: the policies of matches and match_invites apply, so
-- everybody sees only his own rows. Names of other players come from
-- public_profiles, like everywhere in the app.

create view public.online_matches
  with (security_invoker = true)
as
  select m.id,
         m.kind,
         m.seed,
         m.engine_version,
         m.player_a,
         m.player_b,
         (select p.username::text from public.public_profiles as p where p.id = m.player_a) as name_a,
         (select p.username::text from public.public_profiles as p where p.id = m.player_b) as name_b,
         m.setup as setup_a,
         m.setup_b,
         m.picks,
         m.result,
         m.missed_a,
         m.missed_b,
         ceil(extract(epoch from m.deadline_at - statement_timestamp()) * 1000)::bigint as deadline_ms,
         ceil(extract(epoch from m.draft_at - statement_timestamp()) * 1000)::bigint as draft_ms
    from public.matches as m
   where m.kind <> 'bot';

comment on view public.online_matches is
  'Own matches between two humans with the names of both players and the remaining times in milliseconds.';

create view public.open_invites
  with (security_invoker = true)
as
  select i.id,
         i.code,
         i.host_id,
         (select p.username::text from public.public_profiles as p where p.id = i.host_id) as host_name,
         i.to_id,
         (select p.username::text from public.public_profiles as p where p.id = i.to_id) as to_name,
         ceil(extract(epoch from i.expires_at - statement_timestamp()) * 1000)::bigint as expires_ms
    from public.match_invites as i
   where i.expires_at > statement_timestamp();

comment on view public.open_invites is
  'Open invitations of the reader and challenges to him, with names and the remaining time in milliseconds.';

revoke all on table public.online_matches, public.open_invites from public, anon, authenticated, service_role;
grant select on table public.online_matches, public.open_invites to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Realtime: who may listen
-- -----------------------------------------------------------------------------
-- Private channels (protocol.ts): 'match:<match id>' for the two players of
-- this match, 'user:<account id>' for this account. Realtime asks this policy
-- when a client joins a private channel; realtime.topic() is the name of the
-- channel. There is no INSERT policy, so no client can send: the messages
-- come from the functions below only.

create policy "rumble realms: players receive own channels"
  on realtime.messages for select to authenticated
  using (
    extension = 'broadcast'
    and (
      (select realtime.topic()) = 'user:' || (select auth.uid())::text
      or exists (
        select 1
          from public.matches as m
               -- Only a well-formed id is cast; anything else gives NULL.
         where m.id = case
                 when (select realtime.topic())
                      ~ '^match:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                 then substr((select realtime.topic()), 7)::uuid end
           and m.kind <> 'bot'
           and (select auth.uid()) in (m.player_a, m.player_b)
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 5. Helpers of the functions below
-- -----------------------------------------------------------------------------

-- ---- rr_send ------------------------------------------------------------------
-- Broadcasts on a private Realtime channel. Never fails: without Realtime
-- the game goes on, the app asks by itself.
create function public.rr_send(p_topic text, p_event text, p_payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform realtime.send(p_payload, p_event, p_topic, true);
exception
  when others then
    raise warning 'rr_send: no message sent (%): %', sqlstate, sqlerrm;
end;
$$;

comment on function public.rr_send(text, text, jsonb) is
  'Sends a message on a private Realtime channel; an error there is only a warning.';

-- ---- rr_deck_setup --------------------------------------------------------------
-- Snapshot of the player's deck with levels and upgrades (engine
-- PlayerConfig); NULL if the stored deck is broken.
create function public.rr_deck_setup(p_user uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cards    text[];
  v_levels   jsonb;
  v_upgrades jsonb;
  v_owned    bigint;
begin
  select d.cards into v_cards from public.decks as d where d.user_id = p_user;
  select jsonb_object_agg(c.card_id, c.level),
         jsonb_object_agg(c.card_id, c.unlocked_upgrades),
         count(*)
    into v_levels, v_upgrades, v_owned
    from public.player_cards as c
   where c.user_id = p_user and c.card_id = any (v_cards);
  if v_cards is null or v_owned <> 4 then
    return null;
  end if;
  return jsonb_build_object('deck', to_jsonb(v_cards), 'levels', v_levels, 'upgrades', v_upgrades);
end;
$$;

comment on function public.rr_deck_setup(uuid) is
  'Snapshot of the deck of a player (engine PlayerConfig); NULL if the deck is broken.';

-- ---- rr_has_open_match ------------------------------------------------------------
-- Any open match of the player, on either side.
create function public.rr_has_open_match(p_user uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return exists (select 1 from public.matches as m where m.player_a = p_user and m.result = 'pending')
      or exists (select 1 from public.matches as m where m.player_b = p_user and m.result = 'pending');
end;
$$;

comment on function public.rr_has_open_match(uuid) is
  'Whether the player has an open match of any kind on either side. The caller holds the lock on the profile.';

-- ---- rr_match_starts --------------------------------------------------------------
-- A match with these players starts: they leave the queue and their
-- invitations are withdrawn. The caller holds the locks on their profiles.
create function public.rr_match_starts(p_players uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_to uuid;
begin
  delete from public.match_queue as q where q.user_id = any (p_players);
  for v_to in
    delete from public.match_invites as i where i.host_id = any (p_players) returning i.to_id
  loop
    -- A challenge disappears from the friend's list. For the one who has just
    -- accepted it this message is harmless.
    if v_to is not null then
      perform public.rr_send('user:' || v_to::text, 'invite', '{}'::jsonb);
    end if;
  end loop;
end;
$$;

comment on function public.rr_match_starts(uuid[]) is
  'Removes the players of a new match from the queue and withdraws their invitations.';

-- ---- rr_new_online_match ----------------------------------------------------------
-- Inserts a match between two humans. The caller holds the locks on both
-- profiles and has checked everything but the numbers.
create function public.rr_new_online_match(
  p_kind text, p_player_a uuid, p_player_b uuid, p_setup_a jsonb, p_setup_b jsonb,
  p_seed bigint, p_engine_version integer, p_turn_ms integer)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_id  uuid;
begin
  if p_turn_ms is null or p_turn_ms <= 0 then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;
  begin
    insert into public.matches as m
      (kind, player_a, player_b, seed, engine_version, setup, setup_b, draft_at, deadline_at)
    values
      (p_kind, p_player_a, p_player_b, p_seed, p_engine_version, p_setup_a, p_setup_b,
       v_now, v_now + p_turn_ms * interval '1 millisecond')
    returning m.id into v_id;
  exception
    when check_violation or not_null_violation then
      raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end;
  perform public.rr_match_starts(array[p_player_a, p_player_b]);
  return v_id;
end;
$$;

comment on function public.rr_new_online_match(text, uuid, uuid, jsonb, jsonb, bigint, integer, integer) is
  'Creates a match between two humans; the caller has locked and checked both. Errors rr:bad_request.';

-- ---- rr_online_match --------------------------------------------------------------
-- A match between humans in which p_user plays, as the JSON object
-- OnlineMatchRow of the contract; NULL if there is none.
create function public.rr_online_match(p_user uuid, p_match uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_row jsonb;
begin
  select jsonb_build_object(
           'id', m.id,
           'kind', m.kind,
           'seed', m.seed,
           'engine_version', m.engine_version,
           'player_a', m.player_a,
           'player_b', m.player_b,
           'setups', jsonb_build_array(m.setup, m.setup_b),
           'picks', m.picks,
           'result', m.result,
           'missed', jsonb_build_array(m.missed_a, m.missed_b),
           'deadline_ms', ceil(extract(epoch from m.deadline_at - v_now) * 1000)::bigint,
           'draft_ms', ceil(extract(epoch from m.draft_at - v_now) * 1000)::bigint,
           'bookings', case when m.booking_a is not null
                            then jsonb_build_array(m.booking_a, m.booking_b) end)
    into v_row
    from public.matches as m
   where m.id = p_match
     and m.kind <> 'bot'
     and p_user in (m.player_a, m.player_b);
  return v_row;
end;
$$;

comment on function public.rr_online_match(uuid, uuid) is
  'A match between humans of this player as JSON (OnlineMatchRow); NULL if there is none.';

-- ---- rr_open_online_match_id, rr_open_online_match ---------------------------------
-- The open match between humans of p_user, if any: its id, and the whole row.
create function public.rr_open_online_match_id(p_user uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return coalesce(
    (select m.id from public.matches as m
      where m.player_a = p_user and m.result = 'pending' and m.kind <> 'bot'),
    (select m.id from public.matches as m
      where m.player_b = p_user and m.result = 'pending' and m.kind <> 'bot'));
end;
$$;

comment on function public.rr_open_online_match_id(uuid) is
  'Id of the open match between humans of this player; NULL if there is none.';

create function public.rr_open_online_match(p_user uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return public.rr_online_match(p_user, public.rr_open_online_match_id(p_user));
end;
$$;

comment on function public.rr_open_online_match(uuid) is
  'The open match between humans of this player as JSON (OnlineMatchRow); NULL if there is none.';

-- ---- rr_send_state ------------------------------------------------------------------
-- Sends the state (OnlineMatchState) of a match row of rr_online_match to
-- both players.
create function public.rr_send_state(p_row jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.rr_send(
    'match:' || (p_row ->> 'id'),
    'state',
    jsonb_build_object(
      'picks', p_row -> 'picks',
      'result', p_row -> 'result',
      'missed', p_row -> 'missed',
      'deadlineMs', p_row -> 'deadline_ms',
      'draftMs', p_row -> 'draft_ms'));
end;
$$;

comment on function public.rr_send_state(jsonb) is
  'Broadcasts the state of a match (a row of rr_online_match) to both players.';

-- -----------------------------------------------------------------------------
-- 6. Running match
-- -----------------------------------------------------------------------------

-- ---- rr_append_pick -----------------------------------------------------------------
-- Appends one pick. p_expected = number of picks the server has seen: if
-- another pick came first, nothing happens (rr:stale). p_draft_ms: the pick
-- ended the draft, the next one becomes visible after this time (NULL inside
-- a draft). The next pick is due p_turn_ms after the later of now and the
-- opening of the draft. p_user may be either player (a timeout is claimed by
-- the other one); whose turn it is has been checked by the Edge Function.
create function public.rr_append_pick(
  p_user uuid, p_match uuid, p_expected integer, p_slot integer, p_missed integer[],
  p_draft_ms integer, p_turn_ms integer)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_match public.matches;
  v_now   timestamptz;
  v_draft timestamptz;
  v_row   jsonb;
begin
  select m.* into v_match
    from public.matches as m
   where m.id = p_match and m.kind <> 'bot' and p_user in (m.player_a, m.player_b)
     for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:match_not_found';
  end if;
  if v_match.result <> 'pending' then
    raise exception using errcode = 'P0001', message = 'rr:match_not_pending';
  end if;
  if p_expected is distinct from jsonb_array_length(v_match.picks) then
    raise exception using errcode = 'P0001', message = 'rr:stale';
  end if;
  if p_slot is null or p_slot < 0 or p_turn_ms is null or p_turn_ms <= 0 or p_draft_ms < 0
     or p_missed is null or cardinality(p_missed) <> 2
     or p_missed[1] is null or p_missed[1] < 0 or p_missed[2] is null or p_missed[2] < 0 then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;

  v_now := clock_timestamp();
  v_draft := case when p_draft_ms is null then v_match.draft_at
                  else v_now + p_draft_ms * interval '1 millisecond' end;
  update public.matches as m
     set picks = m.picks || to_jsonb(p_slot),
         missed_a = p_missed[1],
         missed_b = p_missed[2],
         draft_at = v_draft,
         deadline_at = greatest(v_now, v_draft) + p_turn_ms * interval '1 millisecond'
   where m.id = p_match;

  v_row := public.rr_online_match(p_user, p_match);
  perform public.rr_send_state(v_row);
  return v_row;
end;
$$;

comment on function public.rr_append_pick(uuid, uuid, integer, integer, integer[], integer, integer) is
  'match_pick / match_timeout: appends pick number p_expected and sets the next deadline. Errors rr:match_not_found | match_not_pending | stale | bad_request.';

-- ---- rr_finish_online ---------------------------------------------------------------
-- Ends a match between humans exactly once. p_picks are all picks of the
-- match (the stored ones first). A ranked match with a result books both
-- sides: the arrays p_elo_deltas, p_arenas, p_golds and p_packs hold one
-- value per side (A, B). For friendly and abandoned matches they must all be
-- NULL and no profile is touched. A pack is only for the winner.
create function public.rr_finish_online(
  p_user uuid, p_match uuid, p_expected integer, p_picks jsonb, p_result text, p_missed integer[],
  p_elo_deltas integer[], p_arenas integer[], p_golds integer[], p_packs boolean[])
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
     or p_picks is null or jsonb_typeof(p_picks) <> 'array' then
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
        'packId', v_pack);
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

comment on function public.rr_finish_online(uuid, uuid, integer, jsonb, text, integer[], integer[], integer[], integer[], boolean[]) is
  'Ends a match between humans once and books both sides of a ranked one. Errors rr:match_not_found | match_not_pending | stale | bad_request.';

-- -----------------------------------------------------------------------------
-- 7. Invitations
-- -----------------------------------------------------------------------------

-- ---- rr_invite_create ---------------------------------------------------------------
-- Opens an invitation of p_user and replaces his older one. With p_to it is a
-- challenge to this friend. rr:stale = another invitation has this code.
create function public.rr_invite_create(
  p_user uuid, p_to uuid, p_code text, p_engine_version integer, p_ttl_ms integer)
returns table (id uuid, code text, host_id uuid, host_name text, to_id uuid, to_name text, expires_ms bigint)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name       text;
  v_old_to     uuid;
  v_constraint text;
begin
  -- Both profiles, also the one of the friend: the foreign key of to_id would
  -- lock it anyway, but then out of order.
  perform 1
     from public.profiles as p
    where p.id in (p_user, p_to)
    order by p.id
      for update;
  select p.username::text into v_name from public.profiles as p where p.id = p_user;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;
  if v_name is null then
    raise exception using errcode = 'P0001', message = 'rr:username_missing';
  end if;
  if public.rr_has_open_match(p_user) then
    raise exception using errcode = 'P0001', message = 'rr:match_pending';
  end if;
  if p_to is not null and not exists (
       select 1 from public.friendships as f
        where f.status = 'accepted'
          and ((f.user_id = p_user and f.friend_id = p_to)
            or (f.user_id = p_to and f.friend_id = p_user))) then
    raise exception using errcode = 'P0001', message = 'rr:player_not_found';
  end if;
  if exists (select 1 from public.match_invites as i
              where i.code = p_code and i.host_id <> p_user and i.expires_at > clock_timestamp()) then
    raise exception using errcode = 'P0001', message = 'rr:stale';
  end if;
  if p_ttl_ms is null or p_ttl_ms <= 0 then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;

  delete from public.match_invites as i where i.host_id = p_user returning i.to_id into v_old_to;
  -- An expired invitation of somebody else does not block its code.
  delete from public.match_invites as i
   where i.id in (select x.id
                    from public.match_invites as x
                   where x.code = p_code and x.expires_at <= clock_timestamp()
                     for update skip locked);
  begin
    insert into public.match_invites as i (host_id, to_id, code, engine_version, expires_at)
    values (p_user, p_to, p_code, p_engine_version,
            clock_timestamp() + p_ttl_ms * interval '1 millisecond')
    returning i.id, i.code, i.host_id, i.to_id into id, code, host_id, to_id;
  exception
    when unique_violation then
      -- Somebody else has opened one with this code at the same moment.
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'match_invites_code_key' then
        raise exception using errcode = 'P0001', message = 'rr:stale';
      end if;
      raise;
    when check_violation or not_null_violation then
      raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end;

  host_name := v_name;
  select p.username::text into to_name from public.profiles as p where p.id = p_to;
  expires_ms := p_ttl_ms;

  -- The friend sees the challenge; the one challenged before sees it go.
  if p_to is not null then
    perform public.rr_send('user:' || p_to::text, 'invite', '{}'::jsonb);
  end if;
  if v_old_to is distinct from p_to and v_old_to is not null then
    perform public.rr_send('user:' || v_old_to::text, 'invite', '{}'::jsonb);
  end if;
  return next;
end;
$$;

comment on function public.rr_invite_create(uuid, uuid, text, integer, integer) is
  'invite_create: opens an invitation (p_to: challenge to a friend), replaces the older one. Errors rr:not_found | username_missing | match_pending | player_not_found | stale | bad_request.';

-- ---- rr_invite_cancel ---------------------------------------------------------------
-- The host withdraws the invitation, or the challenged friend declines. The
-- other one of the two is told. Returns the id.
create function public.rr_invite_cancel(p_user uuid, p_invite uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_host  uuid;
  v_to    uuid;
  v_other uuid;
begin
  -- Host and friend of an invitation never change, so read them before the lock.
  select i.host_id into v_host
    from public.match_invites as i
   where i.id = p_invite and p_user in (i.host_id, i.to_id);
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:invite_not_found';
  end if;
  perform 1 from public.profiles as p where p.id = v_host for update;
  delete from public.match_invites as i
   where i.id = p_invite and i.expires_at > clock_timestamp()
  returning i.to_id into v_to;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:invite_not_found';
  end if;
  v_other := case when p_user = v_host then v_to else v_host end;
  if v_other is not null then
    perform public.rr_send('user:' || v_other::text, 'invite', '{}'::jsonb);
  end if;
  return p_invite;
end;
$$;

comment on function public.rr_invite_cancel(uuid, uuid) is
  'invite_cancel: the host withdraws or the challenged friend declines. Errors rr:invite_not_found.';

-- ---- rr_invite_accept ---------------------------------------------------------------
-- Accepts the open invitation with this code and creates the friendly match
-- (host = player A). Returns the id of the match; the host is told.
create function public.rr_invite_accept(
  p_user uuid, p_code text, p_seed bigint, p_engine_version integer, p_turn_ms integer)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name    text;
  v_id      uuid;
  v_host    uuid;
  v_to      uuid;
  v_version integer;
  v_setup_a jsonb;
  v_setup_b jsonb;
  v_match   uuid;
begin
  select p.username::text into v_name from public.profiles as p where p.id = p_user;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;
  if v_name is null then
    raise exception using errcode = 'P0001', message = 'rr:username_missing';
  end if;

  select i.id, i.host_id into v_id, v_host
    from public.match_invites as i
   where i.code = p_code;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:invite_not_found';
  end if;
  perform 1
     from public.profiles as p
    where p.id in (p_user, v_host)
    order by p.id
      for update;
  -- Read again under the lock: it may have been withdrawn, replaced or used
  -- in the meantime.
  select i.to_id, i.engine_version into v_to, v_version
    from public.match_invites as i
   where i.id = v_id and i.expires_at > clock_timestamp();
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:invite_not_found';
  end if;
  if v_host = p_user then
    raise exception using errcode = 'P0001', message = 'rr:invite_self';
  end if;
  if v_to <> p_user then
    raise exception using errcode = 'P0001', message = 'rr:invite_not_found';
  end if;
  if v_version is distinct from p_engine_version then
    raise exception using errcode = 'P0001', message = 'rr:engine_mismatch';
  end if;
  if public.rr_has_open_match(p_user) then
    raise exception using errcode = 'P0001', message = 'rr:match_pending';
  end if;
  if public.rr_has_open_match(v_host) then
    raise exception using errcode = 'P0001', message = 'rr:opponent_busy';
  end if;
  v_setup_a := public.rr_deck_setup(v_host);
  v_setup_b := public.rr_deck_setup(p_user);
  if v_setup_a is null or v_setup_b is null then
    raise exception using errcode = 'P0001', message = 'rr:deck_invalid';
  end if;

  -- Deletes the invitation, too (it is one of the host's).
  v_match := public.rr_new_online_match(
    'friendly', v_host, p_user, v_setup_a, v_setup_b, p_seed, p_engine_version, p_turn_ms);
  perform public.rr_send('user:' || v_host::text, 'match', jsonb_build_object('matchId', v_match));
  return v_match;
end;
$$;

comment on function public.rr_invite_accept(uuid, text, bigint, integer, integer) is
  'invite_accept: creates the friendly match of an open invitation. Errors rr:not_found | username_missing | invite_not_found | invite_self | engine_mismatch | match_pending | opponent_busy | deck_invalid | bad_request.';

-- -----------------------------------------------------------------------------
-- 8. Matchmaking
-- -----------------------------------------------------------------------------

-- ---- rr_queue_poll ------------------------------------------------------------------
-- Enters the queue or renews the entry, then looks for the longest waiting
-- other player with the same engine version who asked within p_seen_ms and
-- whose Elo is close enough: p_window, plus p_window_step for every p_step_ms
-- the longer waiting of the two has waited. The other one becomes player A.
-- Whoever was away longer than p_seen_ms starts waiting again.
-- match_id: the new match, or an open match between humans the player already
-- has (found by the other one's call); NULL = still waiting.
create function public.rr_queue_poll(
  p_user uuid, p_window integer, p_window_step integer, p_step_ms integer, p_seen_ms integer,
  p_seed bigint, p_engine_version integer, p_turn_ms integer)
returns table (match_id uuid, waited_ms bigint)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name        text;
  v_elo         integer;
  v_setup       jsonb;
  v_other_setup jsonb;
  v_now         timestamptz;
  v_seen        interval;
  v_joined      timestamptz;
  v_other       uuid;
begin
  -- One search at a time: two players who ask at the same moment would
  -- otherwise not see each other. Taken before every other lock. The number
  -- only has to be unique among the advisory locks of this database.
  perform pg_advisory_xact_lock(20261224120000);

  select p.username::text, p.elo into v_name, v_elo
    from public.profiles as p
   where p.id = p_user
     for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;
  if v_name is null then
    raise exception using errcode = 'P0001', message = 'rr:username_missing';
  end if;
  if public.rr_has_open_match(p_user) then
    match_id := public.rr_open_online_match_id(p_user);
    if match_id is null then
      raise exception using errcode = 'P0001', message = 'rr:match_pending';
    end if;
    waited_ms := 0;
    return next;
    return;
  end if;
  v_setup := public.rr_deck_setup(p_user);
  if v_setup is null then
    raise exception using errcode = 'P0001', message = 'rr:deck_invalid';
  end if;
  if p_window is null or p_window < 0 or p_window_step is null or p_window_step < 0
     or p_step_ms is null or p_step_ms <= 0 or p_seen_ms is null or p_seen_ms < 0
     or p_seed is null or p_seed not between 0 and 9007199254740991
     or p_engine_version is null or p_engine_version < 1 or p_turn_ms is null or p_turn_ms <= 0 then
    raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end if;

  v_now := clock_timestamp();
  v_seen := p_seen_ms * interval '1 millisecond';
  insert into public.match_queue as q (user_id, engine_version, joined_at, seen_at)
  values (p_user, p_engine_version, v_now, v_now)
  on conflict (user_id) do update
     set engine_version = excluded.engine_version,
         joined_at = case when q.seen_at >= v_now - v_seen then q.joined_at else v_now end,
         seen_at = v_now
  returning q.joined_at into v_joined;
  waited_ms := floor(extract(epoch from v_now - v_joined) * 1000);

  for v_other in
    select q.user_id
      from public.match_queue as q
      join public.profiles as p on p.id = q.user_id
     where q.user_id <> p_user
       and q.engine_version = p_engine_version
       and q.seen_at >= v_now - v_seen
       and abs(p.elo - v_elo) <= p_window + p_window_step::numeric
             * floor(extract(epoch from v_now - least(q.joined_at, v_joined)) * 1000 / p_step_ms)
     order by q.joined_at, q.user_id
  loop
    -- Busy with another action right now: do not wait (that could deadlock),
    -- the next poll will find him.
    perform 1 from public.profiles as p where p.id = v_other for update skip locked;
    continue when not found;
    -- Under the lock: still searching, no match in the meantime, usable deck.
    perform 1 from public.match_queue as q where q.user_id = v_other;
    continue when not found or public.rr_has_open_match(v_other);
    v_other_setup := public.rr_deck_setup(v_other);
    continue when v_other_setup is null;

    match_id := public.rr_new_online_match(
      'ranked', v_other, p_user, v_other_setup, v_setup, p_seed, p_engine_version, p_turn_ms);
    exit;
  end loop;
  return next;
end;
$$;

comment on function public.rr_queue_poll(uuid, integer, integer, integer, integer, bigint, integer, integer) is
  'queue_poll: enters or renews the queue entry and creates a ranked match if an opponent waits. Errors rr:not_found | username_missing | match_pending (open bot match) | deck_invalid | bad_request.';

-- ---- rr_queue_leave -----------------------------------------------------------------
-- Leaves the queue. Returns the open match between humans of the player, if
-- one was found in the meantime.
create function public.rr_queue_leave(p_user uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.profiles as p where p.id = p_user for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;
  delete from public.match_queue as q where q.user_id = p_user;
  return public.rr_open_online_match_id(p_user);
end;
$$;

comment on function public.rr_queue_leave(uuid) is
  'queue_leave: leaves the queue; returns an open match between humans. Errors rr:not_found.';

-- -----------------------------------------------------------------------------
-- 9. The functions for bot matches learn about matches between humans
-- -----------------------------------------------------------------------------

-- ---- rr_create_match ----------------------------------------------------------------
-- As before (initial schema), with two changes: an open match of any kind on
-- either side is rr:match_pending, and whoever starts a bot match leaves the
-- queue and withdraws his invitation.
create or replace function public.rr_create_match(
  p_user uuid, p_bot_level text, p_bot_profile text, p_seed bigint, p_engine_version integer)
returns table (
  id uuid, seed bigint, engine_version integer, bot_level text, bot_profile text, setup jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_username text;
  v_setup    jsonb;
begin
  select p.username::text into v_username from public.profiles as p where p.id = p_user for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'rr:not_found';
  end if;
  if v_username is null then
    raise exception using errcode = 'P0001', message = 'rr:username_missing';
  end if;
  if public.rr_has_open_match(p_user) then
    raise exception using errcode = 'P0001', message = 'rr:match_pending';
  end if;
  v_setup := public.rr_deck_setup(p_user);
  if v_setup is null then
    raise exception using errcode = 'P0001', message = 'rr:deck_invalid';
  end if;

  begin
    insert into public.matches as m (player_a, bot_level, bot_profile, seed, engine_version, setup)
    values (p_user, p_bot_level, p_bot_profile, p_seed, p_engine_version, v_setup)
    returning m.id, m.seed, m.engine_version, m.bot_level, m.bot_profile, m.setup
         into id, seed, engine_version, bot_level, bot_profile, setup;
  exception
    when unique_violation then
      raise exception using errcode = 'P0001', message = 'rr:match_pending';
    when check_violation or not_null_violation then
      raise exception using errcode = 'P0001', message = 'rr:bad_request';
  end;
  perform public.rr_match_starts(array[p_user]);
  return next;
end;
$$;

-- ---- rr_finish_match ----------------------------------------------------------------
-- As before (initial schema), with one change: only bot matches. A match
-- between humans behaves as if it did not exist (rr_finish_online books it).
create or replace function public.rr_finish_match(
  p_user uuid, p_match uuid, p_result text, p_picks jsonb,
  p_elo_delta integer, p_arena integer, p_gold integer, p_with_pack boolean)
returns table (elo integer, highest_arena integer, arena_unlocked boolean, gold integer, pack_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old_arena integer;
begin
  if p_match is null or p_picks is null or jsonb_typeof(p_picks) <> 'array'
     or p_elo_delta is null or p_arena is null or p_gold is null or p_with_pack is null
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
   where m.id = p_match and m.player_a = p_user and m.kind = 'bot' and m.result = 'pending';
  if not found then
    if exists (select 1 from public.matches as m
                where m.id = p_match and m.player_a = p_user and m.kind = 'bot') then
      raise exception using errcode = 'P0001', message = 'rr:match_not_pending';
    end if;
    raise exception using errcode = 'P0001', message = 'rr:match_not_found';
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

-- -----------------------------------------------------------------------------
-- 10. Privileges of the functions
-- -----------------------------------------------------------------------------
-- Only the Edge Function (service_role) may call them. rr_create_match and
-- rr_finish_match keep the privileges they have.
revoke all on function
  public.rr_send(text, text, jsonb),
  public.rr_deck_setup(uuid),
  public.rr_has_open_match(uuid),
  public.rr_match_starts(uuid[]),
  public.rr_new_online_match(text, uuid, uuid, jsonb, jsonb, bigint, integer, integer),
  public.rr_online_match(uuid, uuid),
  public.rr_open_online_match_id(uuid),
  public.rr_open_online_match(uuid),
  public.rr_send_state(jsonb),
  public.rr_append_pick(uuid, uuid, integer, integer, integer[], integer, integer),
  public.rr_finish_online(uuid, uuid, integer, jsonb, text, integer[], integer[], integer[], integer[], boolean[]),
  public.rr_invite_create(uuid, uuid, text, integer, integer),
  public.rr_invite_cancel(uuid, uuid),
  public.rr_invite_accept(uuid, text, bigint, integer, integer),
  public.rr_queue_poll(uuid, integer, integer, integer, integer, bigint, integer, integer),
  public.rr_queue_leave(uuid)
  from public, anon, authenticated;

grant execute on function
  public.rr_send(text, text, jsonb),
  public.rr_deck_setup(uuid),
  public.rr_has_open_match(uuid),
  public.rr_match_starts(uuid[]),
  public.rr_new_online_match(text, uuid, uuid, jsonb, jsonb, bigint, integer, integer),
  public.rr_online_match(uuid, uuid),
  public.rr_open_online_match_id(uuid),
  public.rr_open_online_match(uuid),
  public.rr_send_state(jsonb),
  public.rr_append_pick(uuid, uuid, integer, integer, integer[], integer, integer),
  public.rr_finish_online(uuid, uuid, integer, jsonb, text, integer[], integer[], integer[], integer[], boolean[]),
  public.rr_invite_create(uuid, uuid, text, integer, integer),
  public.rr_invite_cancel(uuid, uuid),
  public.rr_invite_accept(uuid, text, bigint, integer, integer),
  public.rr_queue_poll(uuid, integer, integer, integer, integer, bigint, integer, integer),
  public.rr_queue_leave(uuid)
  to service_role;
