/** The one interface between the client and "the server" (real Supabase or local in-browser). */
import type { CardId } from '@rumble-realms/engine';
import type {
  ApiAction,
  ApiRequestOf,
  ApiResponse,
  ApiResponseOf,
  InviteInfo,
  MatchTicket,
  OnlineMatchState,
  OnlineTicket,
  OwnedCard,
} from '@rumble-realms/shared';

export interface AuthUser {
  id: string;
  isGuest: boolean;
  email: string | null;
}

export interface PackInfo {
  id: string;
  kind: 'match' | 'welcome';
}

export interface PlayerState {
  userId: string;
  /** null until chosen during onboarding. */
  username: string | null;
  usernameChanges: number;
  elo: number;
  highestArena: number;
  gold: number;
  jokers: number;
  gamesPlayed: number;
  cards: Partial<Record<CardId, OwnedCard>>;
  deck: CardId[];
  /** Unopened packs only, oldest first. */
  packs: PackInfo[];
  /** The unfinished bot match (result = 'pending'), else null. Online matches: OnlineBackend. */
  pendingMatch: MatchTicket | null;
}

/** Another player as the lists show them (public fields only). */
export interface PublicPlayer {
  id: string;
  username: string;
  elo: number;
  highestArena: number;
}

/** The caller's friendship rows resolved to players. */
export interface FriendsData {
  friends: PublicPlayer[];
  /** Requests the caller has received and not answered. */
  incoming: PublicPlayer[];
  /** Requests the caller has sent and that are still open. */
  outgoing: PublicPlayer[];
}

/** Read side of friends and leaderboards (SPEC 10, D-094). Writes go through `Backend.call`. */
export interface SocialBackend {
  /** Friendship rows (RLS: own rows only) plus the public profiles of the other players. */
  loadFriends(): Promise<FriendsData>;
  /** The best `limit` players with a username by Elo (ties by id). */
  loadTop(limit: number): Promise<PublicPlayer[]>;
  /** Number of players with a username and more Elo than `elo`. */
  countAbove(elo: number): Promise<number>;
}

export interface OnlineMatchView {
  ticket: OnlineTicket;
  state: OnlineMatchState;
}

/**
 * Read side of online matches (D-099): rows of the views `online_matches` and `open_invites`
 * and the private Realtime channels. Writes go through `Backend.call`. Realtime only makes
 * things faster: every user of `watch…` must also read again from time to time by itself.
 */
export interface OnlineBackend {
  loadMatch(matchId: string): Promise<OnlineMatchView | null>;
  /** The player's open online match, if any. */
  loadOpenMatch(): Promise<OnlineMatchView | null>;
  /** Open invitations: the player's own and challenges to them. */
  loadInvites(): Promise<InviteInfo[]>;
  /** Listens on `match:<id>`. `onStatus`: whether the channel is connected. */
  watchMatch(
    matchId: string,
    onState: (state: OnlineMatchState) => void,
    onStatus?: (connected: boolean) => void,
  ): () => void;
  /** Listens on `user:<own id>`; `match` carries the id of the match that was created. */
  watchUser(
    onEvent: (event: { kind: 'invite' } | { kind: 'match'; matchId: string }) => void,
  ): () => void;
}

export interface Backend {
  readonly mode: 'supabase' | 'local';
  readonly authMethods: { guest: boolean; google: boolean; email: boolean };
  /** Current session (restored from browser storage) or null. */
  getUser(): Promise<AuthUser | null>;
  onAuthChange(listener: (user: AuthUser | null) => void): () => void;
  signInAsGuest(): Promise<AuthUser>;
  /** Redirects to Google. */
  signInWithGoogle(): Promise<void>;
  /** Sends a magic link. */
  signInWithEmail(email: string): Promise<void>;
  /** Links a guest account to Google (SPEC 9). */
  linkGoogle(): Promise<void>;
  linkEmail(email: string): Promise<void>;
  signOut(): Promise<void>;
  loadPlayer(): Promise<PlayerState>;
  isUsernameFree(name: string): Promise<boolean>;
  /** Friends and leaderboards; null in local mode (no server, D-085). */
  readonly social: SocialBackend | null;
  /** Online matches; null in local mode. */
  readonly online: OnlineBackend | null;
  call<A extends ApiAction>(
    action: A,
    request: ApiRequestOf<A>,
  ): Promise<ApiResponse<ApiResponseOf<A>>>;
}

/** Network or server failure (no connection, HTTP 5xx, malformed answer). */
export class BackendUnavailableError extends Error {
  override name = 'BackendUnavailableError';
  constructor(message = 'backend unavailable', options?: { cause?: unknown }) {
    super(message, options);
  }
}
