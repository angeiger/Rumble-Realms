/**
 * Contract between the online logic (game/onlineStore.ts) and the screens (ui/) for matches
 * against humans (SPEC 8.2, D-099). A running online match uses `useGameStore` like a bot match
 * (same `session`, `snapshot`, `report`, same battle and result screen); this store adds what
 * comes before it (searching, inviting) and the turn clock.
 */
import type { MatchEnding } from './matchEnding.ts';
import type { ApiErrorCode, InviteInfo, OnlineMatchKind } from '@rumble-realms/shared';

/**
 * idle      nothing going on
 * searching in the matchmaking queue
 * hosting   own invitation is open (`invite`), waiting for the other player
 * joining   accepting an invitation
 * opening   a match was found or resumed and is being loaded
 * playing   an online match is on the screen (until the player leaves the result)
 */
export type OnlinePhase = 'idle' | 'searching' | 'hosting' | 'joining' | 'opening' | 'playing';

export type OnlineErrorCode = ApiErrorCode | 'unavailable';

/** The running turn clock; `endsAt` on the scale of `performance.now()`. */
export interface TurnClock {
  mine: boolean;
  endsAt: number;
}

export interface OnlineState {
  /** False in local mode (no server): the screens then hide everything online. */
  available: boolean;
  phase: OnlinePhase;
  /** searching: start of the search on the scale of `performance.now()`. */
  searchSince: number | null;
  /** hosting: the own open invitation. `toName` null = link. */
  invite: InviteInfo | null;
  /** Open challenges of friends to this player, newest first. */
  challenges: InviteInfo[];
  /** An unfinished online match that is not on the screen (found when the app starts). */
  openMatch: { matchId: string; kind: OnlineMatchKind; opponentName: string } | null;
  /** Code of a link `/join/<code>` that waits until the player is signed in and has a name. */
  joinCode: string | null;
  /** The last failure; cleared by the next action or `clearError`. */
  error: OnlineErrorCode | null;

  // --- While playing ---
  kind: OnlineMatchKind | null;
  /** null while a battle is shown and when the match is over. */
  clock: TurnClock | null;
  /** Realtime is connected and the last call reached the server. */
  connected: boolean;
  /** Missed picks in a row; 1 means: one more ends the match. */
  missed: { mine: number; theirs: number };
  /** Why the match ended early, as far as the app knows it; null while it runs or when played out. */
  ending: MatchEnding | null;
}

export interface OnlineActions {
  /** Starts the matchmaking; ends in a ranked match, or in a bot match after 20 s. */
  search(): Promise<void>;
  cancelSearch(): Promise<void>;
  /** Challenges a friend; the phase becomes `hosting`. */
  challenge(friendId: string): Promise<void>;
  /** Opens an invitation link for anybody; the phase becomes `hosting`. */
  createLink(): Promise<void>;
  /** Withdraws the own invitation. */
  cancelInvite(): Promise<void>;
  /** Accepts a challenge or a link by its code. */
  accept(code: string): Promise<void>;
  /** Declines a challenge. */
  decline(inviteId: string): Promise<void>;
  /** Opens `openMatch`. */
  resume(): Promise<void>;
  /** Gives up the match on the screen or `openMatch`. */
  giveUp(): Promise<void>;
  /** Remembers a code from the address bar (survives the sign-in redirect). */
  setJoinCode(code: string | null): void;
  clearError(): void;
  /**
   * Reads open match and challenges and listens for new ones, while the player is in the menu.
   * Returns the function that stops it.
   */
  watchLobby(): () => void;
  /** After signing out. */
  reset(): void;
}

export type OnlineStore = OnlineState & OnlineActions;

/** The link of an invitation. */
export function inviteLink(code: string, origin: string): string {
  return `${origin}/join/${code}`;
}
