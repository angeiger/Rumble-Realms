/**
 * Local match against a bot (D-034 ff.). Implements `GameSession` on top of the engine.
 *
 * Everything that takes time runs through `advance(dtMs)` (D-035): no timers, no clock reads.
 * All randomness comes from the options (seeds), so a session is fully reproducible.
 */
import { createMatch, currentPlayer, type MatchState } from '@rumble-realms/engine';
import {
  BOT,
  botProfileOf,
  HUMAN,
  matchConfigOf,
  nextBotPick,
  type MatchTicket,
} from '@rumble-realms/shared';
import type { BotThinker } from './botThinker.ts';
import { BOT_THINK_MS } from './config.ts';
import { createSessionCore, infoOf, replayPicks } from './sessionCore.ts';
import type { GameSession } from './types.ts';

export interface LocalSessionOptions {
  /** The server's ticket: seed, bot profile and the snapshot of the human's deck (D-084). */
  ticket: MatchTicket;
  /** Name of the human player. The UI shows its own i18n text if this is empty. */
  playerName: string;
  /**
   * Picks already made (resume): replayed at once, without waiting times and without display.
   * Invalid picks are ignored and the match starts from the beginning.
   */
  picks?: readonly number[];
  /** Called after every pick (human and bot) with all picks of the match so far. */
  onPick?: (picks: readonly number[]) => void;
  /** Calculates the bot's picks off the main thread (botThinker.ts). Without it: right here. */
  thinker?: BotThinker | null;
}

/** The session plus access to the engine state, for tests (not part of the contract). */
export interface LocalSessionHandle {
  session: GameSession;
  match: MatchState;
}

/** Like `createLocalSession`, but also returns the engine state (for tests). */
export function createLocalSessionHandle(options: LocalSessionOptions): LocalSessionHandle {
  const { ticket, onPick } = options;
  const thinker = options.thinker ?? null;
  const config = matchConfigOf(ticket);
  if (config === null) {
    throw new Error(
      `createLocalSession: the ticket names an unknown bot profile (${String(ticket.botProfile)}, level ${String(ticket.botLevel)})`,
    );
  }
  const profile = botProfileOf(ticket.botProfile);
  if (profile === null) throw new Error('createLocalSession: unknown bot profile');
  let match: MatchState = createMatch(config);
  const saved = options.picks ?? [];
  if (saved.length > 0 && !replayPicks(match, saved)) {
    // Unusable saved picks: start over instead of crashing.
    match = createMatch(config);
  }
  return createSessionCore({
    match,
    players: [
      infoOf(options.playerName, false, config.players[HUMAN]),
      infoOf(profile.name, true, config.players[BOT]),
    ],
    me: HUMAN,
    auto: {
      due: (state) => currentPlayer(state) === BOT,
      slot: (state) => thinker?.slot(state) ?? nextBotPick(state, ticket),
      delayMs: BOT_THINK_MS,
      ...(thinker === null ? {} : { ready: thinker.ready }),
    },
    ...(onPick === undefined ? {} : { onPick: (picks: readonly number[]) => onPick(picks) }),
  });
}

export function createLocalSession(options: LocalSessionOptions): GameSession {
  return createLocalSessionHandle(options).session;
}
