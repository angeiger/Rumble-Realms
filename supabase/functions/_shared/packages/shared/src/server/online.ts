/**
 * The handlers of matches between two humans (SPEC 4.3, 7.4, 7.5, 8.2, 14.3; D-093, D-099):
 * invitations, matchmaking and the running match. The server owns the picks: it replays the
 * match, checks every pick, plays for a player who is late, and books the result itself.
 *
 * Both players and several requests of one player can act at the same time. Every change names
 * the number of picks it was decided on; if another change came first, the store answers
 * `stale` or `match_not_pending`, nothing has happened, and the handler decides again on the
 * new state. A match is therefore booked at most once.
 */
import { BOT_LEVELS, ENGINE_VERSION, getOffer, LOSS_GOLD } from '../../../engine/src/index.ts';
import type { BotLevelId, MatchState, PlayerIndex, Winner } from '../../../engine/src/index.ts';
import {
  CHALLENGE_TTL_MS,
  INVITE_LINK_TTL_MS,
  MATCH_START_MS,
  MISSED_PICKS_LIMIT,
  PICK_GRACE_MS,
  PICK_TIME_MS,
  QUEUE_BOT_AFTER_MS,
  QUEUE_SEEN_MS,
  QUEUE_STEP_MS,
  QUEUE_WINDOW,
  QUEUE_WINDOW_STEP,
  STALE_MATCH_MS,
} from '../data/online.ts';
import {
  battleDisplayMs,
  newInviteCode,
  onlineConfigOf,
  onlineResultOf,
  playOnlinePick,
  replayOnline,
  slotsOnOffer,
} from '../online.ts';
import { PACK_MIN_ROUNDS, PAIR_DAILY_MATCHES } from '../data/server.ts';
import { arenaForElo, eloChange } from '../progression.ts';
import type { MatchOutcome, OnlineMatchState, ProfileRow } from '../protocol.ts';
import {
  checkVersion,
  err,
  newSeed,
  ok,
  onlineStateOf,
  SCORE,
  startBotMatch,
  storeFailure,
} from './common.ts';
import type { ActionHandler, ApiFailure, ApiResultOf, ServerStore } from './common.ts';
import { sideOf } from './onlineStore.ts';
import type { NewMatchInput, OnlineMatchRow, QueueRules, SideBooking } from './onlineStore.ts';
import type { ServerEnv, StoreResult } from './store.ts';

/** How often a change is decided on the current state before giving up with `internal`. */
const MAX_ATTEMPTS = 5;
/** How many codes are tried for one invitation. */
const CODE_ATTEMPTS = 5;

const QUEUE_RULES: QueueRules = {
  window: QUEUE_WINDOW,
  windowStep: QUEUE_WINDOW_STEP,
  stepMs: QUEUE_STEP_MS,
  seenMs: QUEUE_SEEN_MS,
};

const TURN_MS = PICK_TIME_MS + PICK_GRACE_MS;

function newMatch(env: ServerEnv): NewMatchInput {
  return { seed: newSeed(env), engineVersion: ENGINE_VERSION, turnMs: MATCH_START_MS + TURN_MS };
}

function opponentOf(side: PlayerIndex): PlayerIndex {
  return side === 0 ? 1 : 0;
}

/** The result of a finished match from the point of view of `side`. */
export function onlineOutcomeOf(
  result: 'a_won' | 'b_won' | 'draw',
  side: PlayerIndex,
): MatchOutcome {
  if (result === 'draw') return 'draw';
  return (result === 'a_won') === (side === 0) ? 'win' : 'loss';
}

// ---------------------------------------------------------------------------
// Matches of another engine version
// ---------------------------------------------------------------------------

/**
 * Closes a running match of another engine version, which nobody can play on, without any
 * booking. Another request may close it first: the outcome is the same.
 */
async function abandon(store: ServerStore, user: string, row: OnlineMatchRow): Promise<void> {
  let current: OnlineMatchRow | null = row;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (current === null || current.result !== 'pending') return;
    const r = await store.finishOnline(user, current.id, {
      expected: current.picks.length,
      picks: current.picks,
      result: 'abandoned',
      missed: current.missed,
      sides: null,
      pairLimit: PAIR_DAILY_MATCHES,
    });
    if (r.ok) return;
    current = await store.getOnlineMatch(user, row.id);
  }
  throw new Error(`cannot close match ${row.id} of engine ${row.engine_version}`);
}

/**
 * Ends a match that both players have left (its pick is overdue by more than STALE_MATCH_MS),
 * exactly as `match_timeout` would: the player whose pick is due gives up. Returns the match
 * that is still open afterwards: null, or the one somebody has just come back to.
 */
async function settleLeft(
  store: ServerStore,
  user: string,
  row: OnlineMatchRow,
): Promise<OnlineMatchRow | null> {
  const state = stateAfter(row, row.picks.length);
  const late = getOffer(state).player;
  const missed = withMissed(row.missed, late, row.missed[late] + 1);
  const r = await giveUp(store, user, row, state, late, missed);
  return r.ok ? null : store.getOpenOnlineMatch(user);
}

/**
 * The open match between humans of `user`, if it is still being played. One of another engine
 * version and one that both players have left are closed first: they would block every new match.
 */
export async function openOnlineMatch(
  store: ServerStore,
  user: string,
): Promise<OnlineMatchRow | null> {
  const row = await store.getOpenOnlineMatch(user);
  if (row === null) return null;
  if (row.engine_version !== ENGINE_VERSION) {
    await abandon(store, user, row);
    return null;
  }
  const left = row.deadline_ms !== null && -row.deadline_ms > STALE_MATCH_MS;
  return left ? settleLeft(store, user, row) : row;
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

export const handleInviteCreate: ActionHandler<'invite_create'> = async (store, env, user, req) => {
  const mismatch = checkVersion(req.engineVersion);
  if (mismatch !== null) return mismatch;
  if ((await openOnlineMatch(store, user)) !== null) return err('match_pending');
  const to = req.friendId ?? null;
  for (let attempt = 1; ; attempt++) {
    const r = await store.createInvite(user, {
      to,
      code: newInviteCode(env.randInt),
      engineVersion: ENGINE_VERSION,
      ttlMs: to === null ? INVITE_LINK_TTL_MS : CHALLENGE_TTL_MS,
    });
    if (r.ok) return ok({ invite: r.value });
    // The code is in use: try another one.
    if (r.code === 'stale' && attempt < CODE_ATTEMPTS) continue;
    return storeFailure('invite_create', r.code, [
      'username_missing',
      'match_pending',
      'player_not_found',
    ]);
  }
};

export const handleInviteCancel: ActionHandler<'invite_cancel'> = async (
  store,
  _env,
  user,
  req,
) => {
  const r = await store.cancelInvite(user, req.inviteId);
  if (!r.ok) return storeFailure('invite_cancel', r.code, ['invite_not_found']);
  return ok({ inviteId: r.value.id });
};

export const handleInviteAccept: ActionHandler<'invite_accept'> = async (store, env, user, req) => {
  const mismatch = checkVersion(req.engineVersion);
  if (mismatch !== null) return mismatch;
  // Only to drop an outdated match; the store checks for a running one in its own order.
  await openOnlineMatch(store, user);
  const r = await store.acceptInvite(user, req.code, newMatch(env));
  if (!r.ok) {
    return storeFailure('invite_accept', r.code, [
      'username_missing',
      'invite_not_found',
      'invite_self',
      'engine_mismatch',
      'match_pending',
      'opponent_busy',
      'deck_invalid',
    ]);
  }
  return ok({ matchId: r.value.matchId });
};

// ---------------------------------------------------------------------------
// Matchmaking
// ---------------------------------------------------------------------------

/** The bot level whose Elo is nearest to `elo`; the weaker one if two are equally near. */
export function botLevelForElo(elo: number): BotLevelId {
  const levels = (Object.keys(BOT_LEVELS) as BotLevelId[]).sort(
    (a, b) => BOT_LEVELS[a].elo - BOT_LEVELS[b].elo,
  );
  const distance = (level: BotLevelId): number => Math.abs(BOT_LEVELS[level].elo - elo);
  return levels.reduce((best, level) => (distance(level) < distance(best) ? level : best));
}

export const handleQueuePoll: ActionHandler<'queue_poll'> = async (store, env, user, req) => {
  const mismatch = checkVersion(req.engineVersion);
  if (mismatch !== null) return mismatch;
  const open = await openOnlineMatch(store, user);
  if (open !== null) return ok({ state: 'matched', matchId: open.id });

  const r = await store.queuePoll(user, QUEUE_RULES, newMatch(env));
  if (!r.ok) {
    return storeFailure('queue_poll', r.code, [
      'username_missing',
      'match_pending',
      'deck_invalid',
    ]);
  }
  const { matchId, waitedMs } = r.value;
  if (matchId !== null) return ok({ state: 'matched', matchId });
  if (waitedMs < QUEUE_BOT_AFTER_MS) return ok({ state: 'waiting', waitedMs });

  // Nobody is there: a bot. Leaving the queue first makes sure that nobody finds the player
  // any more; somebody may have done so just now.
  const left = await store.queueLeave(user);
  if (!left.ok) return storeFailure('queue_poll', left.code, []);
  if (left.value.matchId !== null) return ok({ state: 'matched', matchId: left.value.matchId });
  const profile = await store.getProfile(user);
  if (profile === null) return storeFailure('queue_poll', 'not_found', []);
  const bot = await startBotMatch(store, env, 'queue_poll', user, botLevelForElo(profile.elo));
  if (bot.ok) return ok({ state: 'bot', ticket: bot.data.ticket });
  if (bot.error.code === 'match_pending') {
    // An invitation was accepted in between: that match is on.
    const online = await store.getOpenOnlineMatch(user);
    if (online !== null) return ok({ state: 'matched', matchId: online.id });
  }
  return bot;
};

export const handleQueueLeave: ActionHandler<'queue_leave'> = async (store, _env, user) => {
  const r = await store.queueLeave(user);
  if (!r.ok) return storeFailure('queue_leave', r.code, []);
  return ok({ matchId: r.value.matchId });
};

// ---------------------------------------------------------------------------
// Running match
// ---------------------------------------------------------------------------

type StateResult = ApiResultOf<'match_pick'>;

/**
 * What is booked for `side`; `quitter` gave up or was away and gets no consolation gold. The
 * winner gets a pack only if enough rounds were fought: else a second account that gives up at
 * once would be an endless source of packs.
 */
function sideBooking(
  profiles: readonly [ProfileRow, ProfileRow],
  side: PlayerIndex,
  result: 'a_won' | 'b_won' | 'draw',
  quitter: PlayerIndex | null,
  rounds: number,
): SideBooking {
  const { elo, games_played } = profiles[side];
  const outcome = onlineOutcomeOf(result, side);
  const eloDelta = eloChange({
    elo,
    opponentElo: profiles[opponentOf(side)].elo,
    score: SCORE[outcome],
    gamesPlayed: games_played,
    vsBot: false,
  });
  return {
    eloDelta,
    arena: arenaForElo(elo + eloDelta),
    gold: outcome === 'win' || side === quitter ? 0 : LOSS_GOLD,
    withPack: outcome === 'win' && rounds >= PACK_MIN_ROUNDS,
  };
}

/** Ends the match with this winner and books both sides (ranked matches only). */
async function finish(
  store: ServerStore,
  user: string,
  row: OnlineMatchRow,
  end: {
    picks: number[];
    winner: Winner;
    missed: [number, number];
    quitter: PlayerIndex | null;
    /** Rounds fought to their end. */
    rounds: number;
  },
): Promise<StoreResult<OnlineMatchRow>> {
  const result = onlineResultOf(end.winner);
  let sides: [SideBooking, SideBooking] | null = null;
  if (row.kind === 'ranked') {
    // Elo and games played change only with a finished match, and this one is the only open
    // match of both players: the profiles cannot change before the booking.
    const [a, b] = await Promise.all([
      store.getProfile(row.player_a),
      store.getProfile(row.player_b),
    ]);
    if (a === null || b === null) throw new Error(`match ${row.id}: a player has no profile`);
    sides = [
      sideBooking([a, b], 0, result, end.quitter, end.rounds),
      sideBooking([a, b], 1, result, end.quitter, end.rounds),
    ];
  }
  return store.finishOnline(user, row.id, {
    expected: row.picks.length,
    picks: end.picks,
    result,
    missed: end.missed,
    sides,
    pairLimit: PAIR_DAILY_MATCHES,
  });
}

/** `quitter` gives up: the other player wins. `state` is the match after all picks of `row`. */
function giveUp(
  store: ServerStore,
  user: string,
  row: OnlineMatchRow,
  state: MatchState,
  quitter: PlayerIndex,
  missed: [number, number] = row.missed,
): Promise<StoreResult<OnlineMatchRow>> {
  return finish(store, user, row, {
    picks: row.picks,
    winner: opponentOf(quitter),
    missed,
    quitter,
    rounds: state.rounds.length,
  });
}

/** Plays a checked slot on `state`, the match after all picks of `row`. */
function play(
  store: ServerStore,
  user: string,
  row: OnlineMatchRow,
  state: MatchState,
  slot: number,
  missed: [number, number],
): Promise<StoreResult<OnlineMatchRow>> {
  const ticks = playOnlinePick(state, slot);
  if (state.winner !== null) {
    const picks = [...row.picks, slot];
    const rounds = state.rounds.length;
    return finish(store, user, row, { picks, winner: state.winner, missed, quitter: null, rounds });
  }
  return store.appendPick(user, row.id, {
    expected: row.picks.length,
    slot,
    missed,
    draftMs: ticks === null ? null : battleDisplayMs(ticks),
    turnMs: TURN_MS,
  });
}

/** The match after the first `count` picks of `row`. */
function stateAfter(row: OnlineMatchRow, count: number): MatchState {
  const cfg = onlineConfigOf({ seed: row.seed, players: row.setups });
  return replayOnline(cfg, row.picks.slice(0, count)).state;
}

function withMissed(
  missed: readonly [number, number],
  side: PlayerIndex,
  value: number,
): [number, number] {
  return side === 0 ? [value, missed[1]] : [missed[0], value];
}

type Decision = ApiFailure | OnlineMatchState | Promise<StoreResult<OnlineMatchRow>>;

/**
 * Reads the match and lets `decide` answer directly (an error or the current state) or make
 * one change; decides again if another request changed the match first.
 */
async function changeMatch(
  store: ServerStore,
  action: 'match_pick' | 'match_timeout' | 'match_forfeit',
  user: string,
  matchId: string,
  decide: (row: OnlineMatchRow, me: PlayerIndex) => Decision,
): Promise<StateResult> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const row = await store.getOnlineMatch(user, matchId);
    const me = row === null ? null : sideOf(row, user);
    if (row === null || me === null) return err('match_not_found');
    if (row.result === 'pending' && row.engine_version !== ENGINE_VERSION) {
      await abandon(store, user, row);
      return err(
        'engine_mismatch',
        `match of engine ${row.engine_version}, server ${ENGINE_VERSION}`,
      );
    }
    const decision = decide(row, me);
    if ('picks' in decision) return ok({ state: decision });
    if ('ok' in decision) return decision;
    const r = await decision;
    if (r.ok) return ok({ state: onlineStateOf(r.value) });
    if (r.code !== 'stale' && r.code !== 'match_not_pending') {
      return storeFailure(action, r.code, ['match_not_found']);
    }
  }
  return err('internal', `${action}: the match kept changing`);
}

export const handleMatchPick: ActionHandler<'match_pick'> = (store, _env, user, req) =>
  changeMatch(store, 'match_pick', user, req.matchId, (row, me) => {
    const { pickIndex, slot } = req;
    const over = row.result !== 'pending';
    if (pickIndex < row.picks.length && row.picks[pickIndex] === slot) {
      // The same pick again (the first answer was lost), if it was this player's. Picks of
      // another engine version cannot be replayed.
      const mine =
        row.engine_version === ENGINE_VERSION && getOffer(stateAfter(row, pickIndex)).player === me;
      if (mine) return onlineStateOf(row);
    }
    if (over) return err('match_over');
    if (pickIndex !== row.picks.length) return err('not_your_turn');
    const state = stateAfter(row, pickIndex);
    if (getOffer(state).player !== me) return err('not_your_turn');
    if (slot >= slotsOnOffer(state)) return err('bad_slot');
    return play(store, user, row, state, slot, withMissed(row.missed, me, 0));
  });

export const handleMatchTimeout: ActionHandler<'match_timeout'> = (store, env, user, req) =>
  changeMatch(store, 'match_timeout', user, req.matchId, (row) => {
    if (row.deadline_ms === null || row.picks.length > req.pickIndex) return onlineStateOf(row);
    if (row.picks.length < req.pickIndex) return err('not_your_turn');
    if (row.deadline_ms >= 0) return err('too_early');
    const state = stateAfter(row, row.picks.length);
    const late = getOffer(state).player;
    const count = row.missed[late] + 1;
    const missed = withMissed(row.missed, late, count);
    if (-row.deadline_ms > STALE_MATCH_MS || count >= MISSED_PICKS_LIMIT) {
      return giveUp(store, user, row, state, late, missed);
    }
    return play(store, user, row, state, env.randInt(slotsOnOffer(state)), missed);
  });

export const handleMatchForfeit: ActionHandler<'match_forfeit'> = (store, _env, user, req) =>
  changeMatch(store, 'match_forfeit', user, req.matchId, (row, me) =>
    row.result === 'pending'
      ? giveUp(store, user, row, stateAfter(row, row.picks.length), me)
      : onlineStateOf(row),
  );
