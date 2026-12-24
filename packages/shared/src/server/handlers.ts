/**
 * The server logic of the `api` Edge Function (protocol.ts, SPEC 14.2, D-085): one function
 * per action, those of matches between humans in online.ts. The handlers check the request
 * against the game rules (progression.ts, username.ts, match.ts), compute what is booked
 * (costs, Elo, rewards, pack content) and let the store book it atomically (store.ts). The
 * same code runs on the server (SupabaseStore) and in the client's local mode (MemoryStore).
 *
 * Errors the store reports are mapped to API codes: expected ones with the same name 1:1,
 * `not_found` (no profile) to `unauthorized`, anything else to `internal` with a detail.
 * Exceptions of the store are not caught: the Edge Function answers them with 500.
 *
 * No runtime dependencies besides the engine; runs in the browser, in Node and in Deno.
 */
import { BOT_LEVELS, ENGINE_VERSION, FREE_RENAMES, LOSS_GOLD } from '../../../engine/src/index.ts';
import type { BotLevelId, CardId } from '../../../engine/src/index.ts';
import { MAX_CALLS_PER_MINUTE, MAX_FRIENDSHIPS, REPORT_MIN_SHARE } from '../data/server.ts';
import { botMatchMinMs, serverCheckPolicy, verifyBotMatch } from '../match.ts';
import {
  arenaForElo,
  checkDeck,
  checkLevelUp,
  checkSpendJokers,
  checkUnlockUpgrade,
  eloChange,
  jokerCost,
  levelUpCost,
  rollPack,
  upgradeUnlockCost,
  welcomeReward,
} from '../progression.ts';
import type { OwnedCard } from '../progression.ts';
import type {
  ApiAction,
  ApiCall,
  ApiResponse,
  ApiResponseOf,
  MatchOutcome,
  NoRewardReason,
  OnlineBooking,
  PackRow,
  PlayerCardRow,
  ProfileRow,
} from '../protocol.ts';
import { checkUsername } from '../username.ts';
import { parseApiCall } from '../validate.ts';
import {
  checkVersion,
  err,
  noProfile,
  ok,
  SCORE,
  startBotMatch,
  storeFailure,
  ticketOfMatch,
} from './common.ts';
import type { ActionHandler, ApiFailure, ApiResultOf, ServerStore } from './common.ts';
import {
  handleInviteAccept,
  handleInviteCancel,
  handleInviteCreate,
  handleMatchForfeit,
  handleMatchPick,
  handleMatchTimeout,
  handleQueueLeave,
  handleQueuePoll,
  onlineOutcomeOf,
  openOnlineMatch,
} from './online.ts';
import { sideOf } from './onlineStore.ts';
import type { OnlineMatchRow } from './onlineStore.ts';
import type { FinishMatchInput, MatchRow, ServerEnv, Store } from './store.ts';

export { ticketOfMatch } from './common.ts';
export type { ActionHandler, ApiResultOf, ServerStore } from './common.ts';

/** How often level_up_card reads and checks again after the store reported `stale`. */
const STALE_RETRIES = 1;

const RESULT_OF: Readonly<Record<MatchOutcome, 'a_won' | 'b_won' | 'draw'>> = {
  win: 'a_won',
  loss: 'b_won',
  draw: 'draw',
};

/**
 * Closes a match without any booking (store.ts: everything 0 with 'abandoned'). Only for
 * matches that cannot be judged: another engine version or a broken ticket.
 */
function abandoned(picks: readonly number[]): FinishMatchInput {
  return {
    result: 'abandoned',
    picks: [...picks],
    eloDelta: 0,
    arena: 0,
    gold: 0,
    withPack: false,
    minAgeMs: 0,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function ownedCard(rows: readonly PlayerCardRow[], card: CardId): OwnedCard | undefined {
  const row = rows.find((r) => r.card_id === card);
  return row === undefined
    ? undefined
    : { level: row.level, copies: row.copies, unlockedUpgrades: row.unlocked_upgrades };
}

/**
 * Elo change and arena after a bot match (SPEC 7.5): K halved against bots, the arena of the
 * new Elo (the store keeps the highest arena ever reached).
 */
function eloBooking(
  profile: ProfileRow,
  botLevel: BotLevelId,
  outcome: MatchOutcome,
): { eloDelta: number; arena: number } {
  const eloDelta = eloChange({
    elo: profile.elo,
    opponentElo: BOT_LEVELS[botLevel].elo,
    score: SCORE[outcome],
    gamesPlayed: profile.games_played,
    vsBot: true,
  });
  return { eloDelta, arena: arenaForElo(profile.elo + eloDelta) };
}

/**
 * Books a match as a loss without the consolation gold and without a pack: giving up (D-086)
 * and a report that can never become valid (D-084).
 */
function forfeited(
  profile: ProfileRow,
  botLevel: BotLevelId,
  picks: readonly number[],
): FinishMatchInput {
  const { eloDelta, arena } = eloBooking(profile, botLevel, 'loss');
  return {
    result: 'b_won',
    picks: [...picks],
    eloDelta,
    arena,
    gold: 0,
    withPack: false,
    minAgeMs: 0, // giving up is possible at any time
  };
}

function isKnownBotLevel(level: string): level is BotLevelId {
  return Object.hasOwn(BOT_LEVELS, level);
}

/**
 * Books a pending match. null when done, or when another request closed it in the meantime
 * (the caller goes on either way); else the error to answer.
 */
async function closeMatch(
  store: Store,
  action: ApiAction,
  user: string,
  matchId: string,
  input: FinishMatchInput,
): Promise<ApiFailure | null> {
  const r = await store.finishMatch(user, matchId, input);
  if (r.ok || r.code === 'match_not_pending' || r.code === 'match_not_found') return null;
  return storeFailure(action, r.code, []);
}

// ---------------------------------------------------------------------------
// Profile and collection
// ---------------------------------------------------------------------------

export const handleSetUsername: ActionHandler<'set_username'> = async (store, _env, user, req) => {
  const invalid = checkUsername(req.username);
  if (invalid !== null) return err(invalid);
  const r = await store.setUsername(user, req.username, FREE_RENAMES);
  if (!r.ok) {
    return storeFailure('set_username', r.code, [
      'username_taken',
      'username_locked',
      'username_invalid',
    ]);
  }
  return ok({ username: r.value.username, welcomePackId: r.value.welcomePackId });
};

export const handleSetDeck: ActionHandler<'set_deck'> = async (store, _env, user, req) => {
  const [profile, cards] = await Promise.all([store.getProfile(user), store.getCards(user)]);
  if (profile === null) return noProfile();
  const invalid = checkDeck(req.cards, new Set(cards.map((c) => c.card_id)));
  if (invalid !== null) return err(invalid);
  const r = await store.setDeck(user, req.cards);
  if (!r.ok) return storeFailure('set_deck', r.code, ['deck_invalid']);
  // The store saved exactly the checked list.
  return ok({ cards: [...req.cards] });
};

export const handleLevelUpCard: ActionHandler<'level_up_card'> = async (store, _env, user, req) => {
  for (let attempt = 0; ; attempt++) {
    const [profile, cards] = await Promise.all([store.getProfile(user), store.getCards(user)]);
    if (profile === null) return noProfile();
    const owned = ownedCard(cards, req.card);
    const invalid = checkLevelUp(req.card, owned, profile.gold);
    if (invalid !== null) return err(invalid);
    // checkLevelUp passed, so the card is owned and below the highest level.
    const level = (owned as OwnedCard).level;
    const cost = levelUpCost(req.card, level) as { copies: number; gold: number };
    const r = await store.levelUpCard(user, req.card, level, cost.copies, cost.gold);
    if (r.ok) return ok({ card: req.card, ...r.value });
    // A second request booked a level-up in between: check again with fresh data.
    if (r.code === 'stale' && attempt < STALE_RETRIES) continue;
    return storeFailure('level_up_card', r.code, [
      'card_not_owned',
      'not_enough_copies',
      'not_enough_gold',
    ]);
  }
};

export const handleUnlockUpgrade: ActionHandler<'unlock_upgrade'> = async (
  store,
  _env,
  user,
  req,
) => {
  const [profile, cards] = await Promise.all([store.getProfile(user), store.getCards(user)]);
  if (profile === null) return noProfile();
  const invalid = checkUnlockUpgrade(ownedCard(cards, req.card), req.upgrade, profile.gold);
  if (invalid !== null) return err(invalid);
  const cost = upgradeUnlockCost(req.upgrade);
  const r = await store.unlockUpgrade(user, req.card, req.upgrade, cost.level, cost.gold);
  if (!r.ok) {
    return storeFailure('unlock_upgrade', r.code, [
      'card_not_owned',
      'upgrade_already_unlocked',
      'level_too_low',
      'not_enough_gold',
    ]);
  }
  return ok({ card: req.card, unlockedUpgrades: r.value.unlockedUpgrades, gold: r.value.gold });
};

export const handleSpendJokers: ActionHandler<'spend_jokers'> = async (store, _env, user, req) => {
  const profile = await store.getProfile(user);
  if (profile === null) return noProfile();
  const invalid = checkSpendJokers(req.card, req.copies, profile.jokers, profile.highest_arena);
  if (invalid !== null) return err(invalid);
  const r = await store.spendJokers(user, req.card, req.copies, jokerCost(req.card, req.copies));
  if (!r.ok) return storeFailure('spend_jokers', r.code, ['not_enough_jokers']);
  return ok({ card: req.card, copies: r.value.copies, jokers: r.value.jokers });
};

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

export const handleCreateMatch: ActionHandler<'create_match'> = async (store, env, user, req) => {
  const mismatch = checkVersion(req.engineVersion);
  if (mismatch !== null) return mismatch;
  const profile = await store.getProfile(user);
  if (profile === null) return noProfile();
  if (profile.username === null) return err('username_missing');

  // A match between humans must be finished or given up first.
  if ((await openOnlineMatch(store, user)) !== null) return err('match_pending');

  const pending = await store.getPendingMatch(user);
  if (pending !== null) {
    let input: FinishMatchInput;
    if (pending.engine_version !== ENGINE_VERSION || !isKnownBotLevel(pending.bot_level)) {
      // A match of another engine version can no longer be replayed: drop it.
      input = abandoned([]);
    } else if (req.pending !== 'forfeit') {
      return ok({ ticket: ticketOfMatch(pending), resumed: true });
    } else {
      // Giving up counts as a loss, without the consolation gold.
      input = forfeited(profile, pending.bot_level, []);
    }
    const failed = await closeMatch(store, 'create_match', user, pending.id, input);
    if (failed !== null) return failed;
  }

  return startBotMatch(store, env, 'create_match', user, req.botLevel);
};

/**
 * The answer for a match that is booked already (`repeated: true`).
 *
 * Known gap: a loss without consolation gold (given up with `create_match` pending 'forfeit',
 * or a rejected report: bot_mismatch, bad_picks, leftover) is stored like any other loss
 * (`b_won`, `elo_delta_a`); the gold of a booking is not stored. A repeated report of such a
 * match is therefore answered as a loss with LOSS_GOLD, although 0 gold was booked, and not
 * with `match_rejected`. Only the answer is off; nothing is booked again. Telling these
 * matches apart reliably needs a new column (e.g. the booked gold; D-084): the stored picks
 * do not tell, because the sample check of the hard bot is random and cannot be repeated.
 */
async function bookedResult(
  store: Store,
  user: string,
  match: MatchRow,
  profile: ProfileRow,
): Promise<ApiResultOf<'report_match'>> {
  let outcome: MatchOutcome;
  switch (match.result) {
    case 'a_won':
      outcome = 'win';
      break;
    case 'b_won':
      outcome = 'loss';
      break;
    case 'draw':
      outcome = 'draw';
      break;
    case 'abandoned':
      return err('match_rejected', 'abandoned');
    case 'pending':
      return err('internal', 'report_match: the match is still pending');
  }
  const pack = await store.getPackOfMatch(user, match.id);
  return ok({
    outcome,
    eloDelta: match.elo_delta_a ?? 0,
    elo: profile.elo,
    highestArena: profile.highest_arena,
    arenaUnlocked: false,
    gold: outcome === 'win' ? 0 : LOSS_GOLD,
    packId: pack?.id ?? null,
    repeated: true,
  });
}

/** A win in a ranked match gives a pack; without one, the match ended too early. */
function noRewardOf(booking: OnlineBooking, outcome: MatchOutcome): NoRewardReason | null {
  if (booking.pairLimit) return 'pair_limit';
  return outcome === 'win' && booking.packId === null ? 'early_end' : null;
}

/**
 * The booking of a match between humans from the caller's side (protocol.ts). The server ended
 * and booked it already; a friendly match has no booking.
 */
function onlineBookedResult(
  row: OnlineMatchRow,
  user: string,
  profile: ProfileRow,
): ApiResultOf<'report_match'> {
  const side = sideOf(row, user);
  if (side === null) return err('match_not_found');
  if (row.result === 'pending') return err('match_rejected', 'incomplete');
  if (row.result === 'abandoned') return err('match_rejected', 'abandoned');
  const booking = row.bookings?.[side];
  const outcome = onlineOutcomeOf(row.result, side);
  const noReward = booking === undefined ? null : noRewardOf(booking, outcome);
  return ok({
    outcome,
    eloDelta: booking?.eloDelta ?? 0,
    elo: profile.elo,
    highestArena: profile.highest_arena,
    arenaUnlocked: booking?.arenaUnlocked ?? false,
    gold: booking?.gold ?? 0,
    packId: booking?.packId ?? null,
    repeated: true,
    ...(noReward === null ? {} : { noReward }),
  });
}

export const handleReportMatch: ActionHandler<'report_match'> = async (store, env, user, req) => {
  const [profile, match] = await Promise.all([
    store.getProfile(user),
    store.getMatch(user, req.matchId),
  ]);
  if (profile === null) return noProfile();
  if (match === null) {
    const online = await store.getOnlineMatch(user, req.matchId);
    return online === null ? err('match_not_found') : onlineBookedResult(online, user, profile);
  }
  if (match.result !== 'pending') return bookedResult(store, user, match, profile);

  if (match.engine_version !== ENGINE_VERSION) {
    const failed = await closeMatch(store, 'report_match', user, match.id, abandoned([]));
    return (
      failed ??
      err('engine_mismatch', `match of engine ${match.engine_version}, server ${ENGINE_VERSION}`)
    );
  }

  const verdict = verifyBotMatch(
    ticketOfMatch(match),
    req.picks,
    serverCheckPolicy(match.bot_level, env.randInt, env.now),
  );
  if (!verdict.ok) {
    // Not finished yet: an honest client can play on and report again.
    if (verdict.reason === 'incomplete') return err('match_rejected', 'incomplete');
    if (verdict.reason === 'bad_ticket' || !isKnownBotLevel(match.bot_level)) {
      // The stored match itself is broken, a fault of the server and not of the player:
      // close it without Elo and reward.
      const failed = await closeMatch(store, 'report_match', user, match.id, abandoned(req.picks));
      const detail =
        verdict.reason === 'bad_ticket' ? verdict.detail : `unknown bot level ${match.bot_level}`;
      return failed ?? err('internal', `report_match: bad_ticket: ${detail}`);
    }
    // bot_mismatch, bad_picks, leftover: the report can never become valid. It counts like
    // giving up (D-086): a loss with the Elo change of a loss, no consolation gold, no pack.
    // Else a player could escape a looming loss with a broken report, and a faked bot pick
    // that the sample check of the hard bot catches would cost nothing (D-084).
    const input = forfeited(profile, match.bot_level, req.picks);
    const failed = await closeMatch(store, 'report_match', user, match.id, input);
    // A concurrent report booked the match first (closeMatch gives null then): nothing more is
    // booked, the answer stays the rejection of this report.
    return failed ?? err('match_rejected', verdict.reason);
  }

  // verifyBotMatch accepts only tickets with a profile of a known level.
  const outcome = verdict.outcome;
  const { eloDelta, arena } = eloBooking(profile, match.bot_level, outcome);
  const gold = outcome === 'win' ? 0 : LOSS_GOLD;
  const r = await store.finishMatch(user, match.id, {
    result: RESULT_OF[outcome],
    picks: [...req.picks],
    eloDelta,
    arena,
    gold,
    withPack: outcome === 'win',
    minAgeMs: Math.floor(botMatchMinMs(verdict) * REPORT_MIN_SHARE),
  });
  if (r.ok) {
    return ok({
      outcome,
      eloDelta,
      elo: r.value.elo,
      highestArena: r.value.highestArena,
      arenaUnlocked: r.value.arenaUnlocked,
      gold,
      packId: r.value.packId,
      repeated: false,
    });
  }
  if (r.code === 'match_not_pending') {
    // A second report booked the match in between: answer with its booking.
    const [again, now] = await Promise.all([
      store.getMatch(user, match.id),
      store.getProfile(user),
    ]);
    if (again === null) return err('match_not_found');
    if (now === null) return noProfile();
    return bookedResult(store, user, again, now);
  }
  return storeFailure('report_match', r.code, ['match_not_found', 'report_too_early']);
};

// ---------------------------------------------------------------------------
// Packs
// ---------------------------------------------------------------------------

/** The answer of `open_pack` for a pack that is open already: what the first call has booked. */
function openedPack(pack: PackRow | null): ApiResponse<ApiResponseOf<'open_pack'>> {
  if (pack === null) return err('pack_not_found');
  if (pack.contents === null) return err('pack_already_opened');
  return ok({ reward: pack.contents, cardUnlocked: pack.card_unlocked ?? false });
}

export const handleOpenPack: ActionHandler<'open_pack'> = async (store, env, user, req) => {
  const [profile, pack] = await Promise.all([
    store.getProfile(user),
    store.getPack(user, req.packId),
  ]);
  if (profile === null) return noProfile();
  if (pack === null) return err('pack_not_found');
  if (pack.opened) return openedPack(pack);
  const reward =
    pack.kind === 'welcome' ? welcomeReward() : rollPack(env.randInt, profile.highest_arena);
  const r = await store.openPack(user, pack.id, reward);
  if (!r.ok) {
    // Another call was faster, with a reward of its own.
    if (r.code === 'pack_already_opened') return openedPack(await store.getPack(user, pack.id));
    return storeFailure('open_pack', r.code, ['pack_not_found']);
  }
  return ok({ reward, cardUnlocked: r.value.cardUnlocked });
};

// ---------------------------------------------------------------------------
// Friends (D-094)
// ---------------------------------------------------------------------------

export const handleFriendRequest: ActionHandler<'friend_request'> = async (
  store,
  _env,
  user,
  req,
) => {
  // The store checks everything: the caller's name, the other player (found by name ignoring
  // case), the existing row and the limit of both players, in one atomic step.
  const r = await store.requestFriend(user, req.username, MAX_FRIENDSHIPS);
  if (!r.ok) {
    return storeFailure('friend_request', r.code, [
      'username_missing',
      'player_not_found',
      'friend_self',
      'already_friends',
      'request_pending',
      'friend_limit',
    ]);
  }
  return ok({ friend: { ...r.value.friend }, status: r.value.status });
};

export const handleFriendRespond: ActionHandler<'friend_respond'> = async (
  store,
  _env,
  user,
  req,
) => {
  const r = await store.respondFriend(user, req.playerId, req.accept);
  if (!r.ok) return storeFailure('friend_respond', r.code, ['player_not_found']);
  return ok({ playerId: req.playerId, status: r.value.status });
};

export const handleFriendRemove: ActionHandler<'friend_remove'> = async (
  store,
  _env,
  user,
  req,
) => {
  const r = await store.removeFriend(user, req.playerId);
  if (!r.ok) return storeFailure('friend_remove', r.code, ['player_not_found']);
  return ok({ playerId: req.playerId });
};

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

/** Runs one checked call (see `parseApiCall`) for the authenticated account `user`. */
export function handleApiCall(
  store: ServerStore,
  env: ServerEnv,
  user: string,
  call: ApiCall,
): Promise<ApiResponse<unknown>> {
  switch (call.action) {
    case 'set_username':
      return handleSetUsername(store, env, user, call);
    case 'set_deck':
      return handleSetDeck(store, env, user, call);
    case 'level_up_card':
      return handleLevelUpCard(store, env, user, call);
    case 'unlock_upgrade':
      return handleUnlockUpgrade(store, env, user, call);
    case 'spend_jokers':
      return handleSpendJokers(store, env, user, call);
    case 'create_match':
      return handleCreateMatch(store, env, user, call);
    case 'report_match':
      return handleReportMatch(store, env, user, call);
    case 'open_pack':
      return handleOpenPack(store, env, user, call);
    case 'friend_request':
      return handleFriendRequest(store, env, user, call);
    case 'friend_respond':
      return handleFriendRespond(store, env, user, call);
    case 'friend_remove':
      return handleFriendRemove(store, env, user, call);
    case 'invite_create':
      return handleInviteCreate(store, env, user, call);
    case 'invite_cancel':
      return handleInviteCancel(store, env, user, call);
    case 'invite_accept':
      return handleInviteAccept(store, env, user, call);
    case 'queue_poll':
      return handleQueuePoll(store, env, user, call);
    case 'queue_leave':
      return handleQueueLeave(store, env, user, call);
    case 'match_pick':
      return handleMatchPick(store, env, user, call);
    case 'match_timeout':
      return handleMatchTimeout(store, env, user, call);
    case 'match_forfeit':
      return handleMatchForfeit(store, env, user, call);
  }
}

/**
 * Entry point of the server: counts the call (`rate_limited` above MAX_CALLS_PER_MINUTE), checks
 * the raw JSON body (`bad_request`) and runs it. The local mode has no server to protect and
 * calls `handleApiCall` directly.
 */
export async function handleApiBody(
  store: ServerStore,
  env: ServerEnv,
  user: string,
  body: unknown,
): Promise<ApiResponse<unknown>> {
  if (!(await store.countCall(user, MAX_CALLS_PER_MINUTE))) return err('rate_limited');
  const call = parseApiCall(body);
  if (call === null) return err('bad_request');
  return handleApiCall(store, env, user, call);
}
