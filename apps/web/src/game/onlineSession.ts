/**
 * Match against a human (D-099): `OnlineSession` on top of the shared core. No network and no
 * clock in here; picks of the opponent and corrections of the server come in through `sync`.
 *
 * Two states of the same match run side by side:
 * - `server`: everything the server has confirmed, battles fought out at once. It says how long
 *   a battle takes, whether the match is complete, and it is what the display is rebuilt from.
 * - the core's match: what is on the screen. It may lag behind (a battle is being shown) or be
 *   ahead by own picks that are still on their way to the server.
 */
import {
  cloneMatchState,
  createMatch,
  currentPlayer,
  type MatchState,
  type PlayerIndex,
  type Winner,
} from '@rumble-realms/engine';
import {
  battleDisplayMs,
  onlineConfigOf,
  playOnlinePick,
  type OnlineTicket,
} from '@rumble-realms/shared';
import { DISPLAY_LAG_MS, REMOTE_PICK_MS } from './config.ts';
import { createSessionCore, infoOf, replayPicks } from './sessionCore.ts';
import type { OnlineSession } from './types.ts';

export interface OnlineSessionOptions {
  ticket: OnlineTicket;
  /** The server's picks when the match is opened (resume): replayed without display. */
  picks?: readonly number[];
  /**
   * `OnlineMatchState.draftMs`: if positive, the battle before the current draft is still being
   * shown; the display starts inside it. Default 0.
   */
  draftMs?: number;
  /** The local player has played `slot` as pick number `pickIndex`; it must go to the server. */
  onPick?: (pickIndex: number, slot: number) => void;
}

/** The session plus what the match controller (onlineMatch.ts) needs besides the contract. */
export interface OnlineSessionHandle {
  session: OnlineSession;
  /** The engine state on the screen. */
  readonly match: MatchState;
  /** The confirmed picks play the match to its end (nobody gave up). */
  readonly complete: boolean;
  /** Whose pick the server is waiting for; null when the match is complete. */
  readonly due: PlayerIndex | null;
  /**
   * Shortens what is on the screen if it is far behind the server, e.g. after the app was in
   * the background, so that the player does not lose thinking time to an old battle.
   */
  catchUp(draftMs: number): void;
}

/** Throws if the ticket does not give a valid match. */
export function createOnlineSessionHandle(options: OnlineSessionOptions): OnlineSessionHandle {
  const { ticket, onPick } = options;
  const { me } = ticket;
  const config = onlineConfigOf(ticket);

  let server = createMatch(config);
  /** The last battle of `server`: the state right before it, and its length. */
  let lastBattle: { before: MatchState; ticks: number } | null = null;
  let ended = false;

  /** Adds confirmed picks. Stops at an impossible one (never sent by a server that checks). */
  function confirm(picks: readonly number[]): void {
    for (const slot of picks) {
      if (server.phase !== 'draft') return;
      const lastOfDraft = server.draft.pickIndex === server.draft.order.length - 1;
      const before = lastOfDraft ? cloneMatchState(server) : null;
      try {
        const ticks = playOnlinePick(server, slot);
        if (before !== null && ticks !== null) {
          replayPicks(before, [slot]);
          lastBattle = { before, ticks };
        }
      } catch {
        return;
      }
    }
  }

  /** The state to show when the current draft opens in `draftMs`, and how much to leave out. */
  function displayFor(draftMs: number): { match: MatchState; skipMs: number } {
    if (draftMs <= 0 || lastBattle === null) return { match: cloneMatchState(server), skipMs: 0 };
    return {
      match: cloneMatchState(lastBattle.before),
      skipMs: Math.max(0, battleDisplayMs(lastBattle.ticks) - draftMs),
    };
  }

  confirm(options.picks ?? []);
  const start = displayFor(options.draftMs ?? 0);
  const core = createSessionCore({
    match: start.match,
    players: [
      infoOf(ticket.names[0], false, config.players[0]),
      infoOf(ticket.names[1], false, config.players[1]),
    ],
    me,
    auto: {
      due: (match) => server.picks.length > match.picks.length,
      slot: (match) => server.picks[match.picks.length] as number,
      delayMs: REMOTE_PICK_MS,
    },
    onPick(picks, own) {
      if (own) onPick?.(picks.length - 1, picks[picks.length - 1] as number);
    },
  });
  core.skip(start.skipMs);

  function show(draftMs: number): void {
    const next = displayFor(draftMs);
    core.replace(next.match);
    core.skip(next.skipMs);
  }

  const { session: base } = core;
  const session: OnlineSession = {
    getSnapshot: base.getSnapshot,
    subscribe: base.subscribe,
    get battle() {
      return base.battle;
    },
    get picks() {
      return base.picks;
    },
    play: base.play,
    setSpeed: base.setSpeed,
    advance: base.advance,

    sync(picks) {
      if (ended) return;
      const known = server.picks;
      // The server only ever appends: a shorter list is an older message.
      if (picks.length < known.length) return;
      if (known.some((slot, i) => slot !== picks[i])) {
        server = createMatch(config);
        lastBattle = null;
        confirm(picks);
      } else {
        confirm(picks.slice(known.length));
      }
      const shown = core.match.picks;
      const confirmed = server.picks;
      const wrong = shown.findIndex((slot, i) => i < confirmed.length && slot !== confirmed[i]);
      if (wrong < 0) return;
      // Show the first pick that was different at once; `auto` plays the ones after it.
      const match = createMatch(config);
      replayPicks(match, confirmed.slice(0, wrong + 1));
      core.replace(match);
    },

    end(winner: Winner) {
      if (ended) return;
      ended = true;
      const snapshot = base.getSnapshot();
      if (snapshot.phase === 'finished' && snapshot.winner === winner) return;
      // Played to its end: show how it ended instead of the moment on the screen.
      if (server.winner === winner) core.replace(cloneMatchState(server));
      else core.finish(winner);
    },
  };

  return {
    session,
    get match() {
      return core.match;
    },
    get complete() {
      return server.phase === 'finished';
    },
    get due() {
      return server.phase === 'draft' ? currentPlayer(server) : null;
    },
    catchUp(draftMs) {
      if (ended) return;
      const shownRounds = core.match.rounds.length;
      const behind = server.rounds.length - shownRounds;
      if (behind <= 0) return;
      // Nobody waits for the end of the last battle.
      const target = server.phase === 'finished' ? Infinity : Math.max(0, draftMs);
      if (behind === 1) {
        const ticks = server.rounds[shownRounds]?.result.ticks ?? 0;
        if (core.untilNextDraft(ticks) - target <= DISPLAY_LAG_MS) return;
      }
      show(target);
    },
  };
}

export function createOnlineSession(options: OnlineSessionOptions): OnlineSession {
  return createOnlineSessionHandle(options).session;
}
