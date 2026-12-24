/**
 * Why an online match ended before it was played out, as far as the app can know it. The server
 * sends no reason: only the result and the missed picks in a row per side (`OnlineMatchState`).
 * Giving up and long absence both end the match early without a trace of which one it was,
 * except that this player knows whether they tapped "give up" themselves. So the reasons stay
 * careful: 'gaveUp' is only claimed for the own give-up, and 'missed' only when the missed picks
 * reached the limit.
 */
import type { PlayerIndex } from '@rumble-realms/engine';
import { MISSED_PICKS_LIMIT, type OnlineMatchState } from '@rumble-realms/shared';

/**
 * - `gaveUp`: this player tapped "give up" and lost by it.
 * - `missed`: the side `who` had missed too many picks in a row.
 * - `early`: the match ended before the last battle without one of the above (the other side left,
 *   or was away); `who` is the side that lost, null for a draw.
 * - `abandoned`: the server dropped the match without booking.
 */
export type EndReason = 'gaveUp' | 'missed' | 'early' | 'abandoned';

export interface MatchEnding {
  reason: EndReason;
  /** The side the reason is about: 'me', 'opponent', or null if it is about neither. */
  who: 'me' | 'opponent' | null;
}

export interface EndingInput {
  state: Pick<OnlineMatchState, 'result' | 'missed'>;
  me: PlayerIndex;
  /** The match was played to its end on the screen (the engine decided it). */
  playedOut: boolean;
  /** This player has asked to give up in this match. */
  iGaveUp: boolean;
}

/** null while the match runs or when it was decided by the game itself. */
export function matchEndingOf(input: EndingInput): MatchEnding | null {
  const { state, me, playedOut, iGaveUp } = input;
  if (state.result === 'pending') return null;
  if (state.result === 'abandoned') return { reason: 'abandoned', who: null };
  if (playedOut) return null;
  if (state.result === 'draw') return { reason: 'early', who: null };
  const loser: PlayerIndex = state.result === 'a_won' ? 1 : 0;
  const who = loser === me ? 'me' : 'opponent';
  if ((state.missed[loser] ?? 0) >= MISSED_PICKS_LIMIT) return { reason: 'missed', who };
  if (who === 'me' && iGaveUp) return { reason: 'gaveUp', who };
  return { reason: 'early', who };
}
