/**
 * The bot's decision as it runs in the Web Worker (botWorker.ts), without anything of the
 * browser. A request carries the ticket and the picks so far; the state is played back from
 * them by the engine, exactly as the server does it when it checks a reported match (D-084).
 */
import { createMatch, currentPlayer, type MatchState } from '@rumble-realms/engine';
import {
  BOT,
  matchConfigOf,
  nextBotPick,
  playOnlinePick,
  type MatchTicket,
} from '@rumble-realms/shared';

export interface BotRequest {
  /** Comes back in the answer. */
  id: number;
  ticket: MatchTicket;
  /** All picks of the match so far; the bot's pick is due after them. */
  picks: readonly number[];
}

export interface BotAnswer {
  id: number;
  /** The bot's slot; null if there is no decision for this request. */
  slot: number | null;
}

/**
 * Answers requests one after the other. The match of the last request is kept, so that only the
 * new picks (and at most the battle between them) have to be played.
 */
export function createBotSolver(): (request: BotRequest) => BotAnswer {
  let kept: { ticket: string; match: MatchState } | null = null;

  function stateFor(ticket: MatchTicket, picks: readonly number[]): MatchState | null {
    const key = JSON.stringify(ticket);
    let match = kept !== null && kept.ticket === key ? kept.match : null;
    if (match === null || match.picks.some((slot, i) => slot !== picks[i])) {
      const config = matchConfigOf(ticket);
      if (config === null) return null;
      match = createMatch(config);
    }
    // Only kept again once all picks are in: a pick that throws leaves a half-played match.
    kept = null;
    for (const slot of picks.slice(match.picks.length)) playOnlinePick(match, slot);
    kept = { ticket: key, match };
    return match;
  }

  return ({ id, ticket, picks }) => {
    try {
      const match = stateFor(ticket, picks);
      if (match === null || match.phase !== 'draft' || currentPlayer(match) !== BOT) {
        return { id, slot: null };
      }
      return { id, slot: nextBotPick(match, ticket) };
    } catch {
      return { id, slot: null };
    }
  };
}
