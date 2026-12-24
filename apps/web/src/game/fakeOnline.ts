/**
 * Test helper: a small server for online matches behind a switchable network. It follows the
 * contract in protocol.ts with the real replay logic and measures time with performance.now()
 * (tests run it with fake timers).
 */
import { ENGINE_VERSION, randomConfig, seedRng } from '@rumble-realms/engine';
import {
  battleDisplayMs,
  MATCH_START_MS,
  MISSED_PICKS_LIMIT,
  onlineConfigOf,
  onlineResultOf,
  PICK_GRACE_MS,
  PICK_TIME_MS,
  replayOnline,
  type ApiAction,
  type ApiCall,
  type ApiErrorCode,
  type ApiRequestOf,
  type ApiResponse,
  type ApiResponseOf,
  type InviteInfo,
  type MatchTicket,
  type OnlineMatchKind,
  type OnlineMatchState,
  type OnlineReplay,
} from '@rumble-realms/shared';
import {
  BackendUnavailableError,
  type AuthUser,
  type Backend,
  type OnlineMatchView,
  type PlayerState,
} from '../backend/types.ts';
import { START_DECK } from './config.ts';

export const ME = 'u1';
export const OTHER = 'u2';

const TURN_MS = PICK_TIME_MS + PICK_GRACE_MS;

export interface FakeMatch {
  id: string;
  kind: OnlineMatchKind;
  /** The side of the player whose app is tested. */
  me: 0 | 1;
  seed: number;
  engineVersion: number;
  picks: number[];
  result: OnlineMatchState['result'];
  missed: [number, number];
  deadlineAt: number;
  draftAt: number;
}

export interface FakeInvite extends Omit<InviteInfo, 'expiresMs'> {
  expiresAt: number;
}

const PLAYER: PlayerState = {
  userId: ME,
  username: 'Anna',
  usernameChanges: 0,
  elo: 1000,
  highestArena: 1,
  gold: 0,
  jokers: 0,
  gamesPlayed: 0,
  cards: {},
  deck: [],
  packs: [],
  pendingMatch: null,
};

export class FakeServer {
  match: FakeMatch | null = null;
  invites: FakeInvite[] = [];
  /** Answers of queue_poll and queue_leave, one after the other; the last one stays. */
  queue: ApiResponseOf<'queue_poll'>[] = [{ state: 'waiting', waitedMs: 0 }];
  leave: ApiResponseOf<'queue_leave'> = { matchId: null };

  /** The network: calls and reads fail; messages on the channels are lost. */
  down = false;
  deaf = false;
  /** Calls reach the server, but no answer comes back. */
  loseAnswers = false;
  /** Forced answers per action. */
  errors: Partial<Record<ApiAction, ApiErrorCode>> = {};
  user: AuthUser | null = { id: ME, isGuest: true, email: null };

  calls: ApiAction[] = [];
  reads = 0;
  playerLoads = 0;
  matchWatchers = new Set<{
    onState: (state: OnlineMatchState) => void;
    onStatus: ((up: boolean) => void) | undefined;
  }>();
  userWatchers = new Set<
    (event: { kind: 'invite' } | { kind: 'match'; matchId: string }) => void
  >();
  private authListeners = new Set<(user: AuthUser | null) => void>();
  private nextId = 1;
  private last: { key: string; replay: OnlineReplay } | null = null;

  count(action: ApiAction): number {
    return this.calls.filter((c) => c === action).length;
  }

  // --- Matches ----------------------------------------------------------------------------

  createMatch(me: 0 | 1, seed = 11, kind: OnlineMatchKind = 'ranked'): FakeMatch {
    const now = performance.now();
    this.match = {
      id: `match-${this.nextId++}`,
      kind,
      me,
      seed,
      engineVersion: ENGINE_VERSION,
      picks: [],
      result: 'pending',
      missed: [0, 0],
      deadlineAt: now + MATCH_START_MS + TURN_MS,
      draftAt: now,
    };
    this.invites = [];
    return this.match;
  }

  /** The side whose pick is due, or null. */
  due(): 0 | 1 | null {
    const m = this.match;
    if (m === null || m.result !== 'pending') return null;
    return this.replay(m).draft.offer?.player ?? null;
  }

  /** The match after all picks (kept until the next pick: tests ask in every frame). */
  replay(m: FakeMatch) {
    return this.replayed(m).state;
  }

  private replayed(m: FakeMatch): OnlineReplay {
    const key = `${m.id}:${m.seed}:${m.picks.join()}`;
    if (this.last?.key !== key) {
      this.last = { key, replay: replayOnline(this.config(m), m.picks) };
    }
    return this.last.replay;
  }

  private config(m: FakeMatch) {
    return onlineConfigOf({
      seed: m.seed,
      players: randomConfig(seedRng(m.seed, 1)).players,
    });
  }

  state(m: FakeMatch): OnlineMatchState {
    const now = performance.now();
    return {
      picks: [...m.picks],
      result: m.result,
      missed: [...m.missed],
      deadlineMs: m.result === 'pending' ? m.deadlineAt - now : null,
      draftMs: m.draftAt - now,
    };
  }

  view(m: FakeMatch): OnlineMatchView {
    return {
      ticket: {
        matchId: m.id,
        kind: m.kind,
        seed: m.seed,
        engineVersion: m.engineVersion,
        players: this.config(m).players,
        names: m.me === 0 ? ['Anna', 'Ben'] : ['Ben', 'Anna'],
        me: m.me,
      },
      state: this.state(m),
    };
  }

  append(slot: number, missed = false): void {
    const m = this.match as FakeMatch;
    const side = this.due() as 0 | 1;
    m.missed[side] = missed ? m.missed[side] + 1 : 0;
    if (m.missed[side] >= MISSED_PICKS_LIMIT) return this.finish(side === 0 ? 'b_won' : 'a_won');
    m.picks.push(slot);
    const { state, battleTicks } = this.replayed(m);
    const now = performance.now();
    if (battleTicks !== null) m.draftAt = now + battleDisplayMs(battleTicks);
    m.deadlineAt = Math.max(now, m.draftAt) + TURN_MS;
    if (state.winner !== null) return this.finish(onlineResultOf(state.winner));
    this.send();
  }

  /** The opponent picks, if it is their turn. */
  opponentPicks(slot = 1): boolean {
    const m = this.match;
    if (m === null || this.due() !== (m.me === 0 ? 1 : 0)) return false;
    this.append(slot);
    return true;
  }

  finish(result: OnlineMatchState['result']): void {
    if (this.match === null) return;
    this.match.result = result;
    this.send();
  }

  send(): void {
    const m = this.match;
    if (m === null || this.deaf || this.down) return;
    for (const w of [...this.matchWatchers]) w.onState(this.state(m));
  }

  setChannel(up: boolean): void {
    this.deaf = !up;
    for (const w of [...this.matchWatchers]) w.onStatus?.(up);
  }

  // --- Invitations and accounts ----------------------------------------------------------------

  addInvite(from: string, to: string | null, ttlMs = 60_000, code = 'ABCDEFGH'): FakeInvite {
    const invite: FakeInvite = {
      id: `invite-${this.nextId++}`,
      code,
      hostId: from,
      hostName: from === ME ? 'Anna' : 'Ben',
      toId: to,
      toName: to === null ? null : to === ME ? 'Anna' : 'Ben',
      expiresAt: performance.now() + ttlMs,
    };
    this.invites.push(invite);
    return invite;
  }

  info(invite: FakeInvite): InviteInfo {
    const { expiresAt, ...rest } = invite;
    return { ...rest, expiresMs: expiresAt - performance.now() };
  }

  notify(event: { kind: 'invite' } | { kind: 'match'; matchId: string }): void {
    if (this.deaf || this.down) return;
    for (const w of [...this.userWatchers]) w(event);
  }

  signOut(): void {
    this.user = null;
    for (const l of [...this.authListeners]) l(null);
  }

  // --- The api function --------------------------------------------------------------------------

  private answer(call: ApiCall): ApiResponse<unknown> {
    const fail = (code: ApiErrorCode, detail?: string): ApiResponse<unknown> => ({
      ok: false,
      error: detail === undefined ? { code } : { code, detail },
    });
    const m = this.match;
    const forced = this.errors[call.action];
    if (forced !== undefined) return fail(forced);
    switch (call.action) {
      case 'queue_poll':
        return {
          ok: true,
          data: this.queue.length > 1 ? this.queue.shift() : this.queue[0],
        };
      case 'queue_leave':
        return { ok: true, data: this.leave };
      case 'invite_create':
        return {
          ok: true,
          data: { invite: this.info(this.addInvite(ME, call.friendId ?? null)) },
        };
      case 'invite_cancel': {
        const known = this.invites.some((i) => i.id === call.inviteId);
        this.invites = this.invites.filter((i) => i.id !== call.inviteId);
        return known ? { ok: true, data: { inviteId: call.inviteId } } : fail('invite_not_found');
      }
      case 'invite_accept': {
        if (!this.invites.some((i) => i.code === call.code)) return fail('invite_not_found');
        return { ok: true, data: { matchId: this.createMatch(1, 11, 'friendly').id } };
      }
      case 'match_pick': {
        if (m === null) return fail('match_not_found');
        if (m.picks[call.pickIndex] === call.slot)
          return { ok: true, data: { state: this.state(m) } };
        if (m.result !== 'pending') return fail('match_over');
        if (call.pickIndex !== m.picks.length || this.due() !== m.me) return fail('not_your_turn');
        this.append(call.slot);
        return { ok: true, data: { state: this.state(m) } };
      }
      case 'match_timeout': {
        if (m === null) return fail('match_not_found');
        if (m.result === 'pending' && call.pickIndex === m.picks.length) {
          if (performance.now() < m.deadlineAt) return fail('too_early');
          this.append(2, true);
        }
        return { ok: true, data: { state: this.state(m) } };
      }
      case 'match_forfeit':
        if (m === null) return fail('match_not_found');
        if (m.result === 'pending') this.finish(m.me === 0 ? 'b_won' : 'a_won');
        return { ok: true, data: { state: this.state(m) } };
      case 'report_match': {
        if (m === null) return fail('match_not_found');
        if (m.result === 'pending') return fail('match_rejected', 'incomplete');
        const won = m.result === (m.me === 0 ? 'a_won' : 'b_won');
        return {
          ok: true,
          data: {
            outcome: m.result === 'draw' ? 'draw' : won ? 'win' : 'loss',
            eloDelta: won ? 16 : -16,
            elo: won ? 1016 : 984,
            highestArena: 1,
            arenaUnlocked: false,
            gold: won ? 0 : 10,
            packId: null,
            repeated: true,
          },
        };
      }
      default:
        return fail('bad_request');
    }
  }

  backend(): Backend {
    const read = async <T>(value: () => T): Promise<T> => {
      this.reads++;
      if (this.down || this.loseAnswers) throw new BackendUnavailableError();
      return value();
    };
    const unsupported = async (): Promise<never> => {
      throw new BackendUnavailableError();
    };
    return {
      mode: 'supabase',
      authMethods: { guest: true, google: false, email: false },
      social: null,
      getUser: async () => this.user,
      checkSession: async () => this.user,
      onAuthChange: (listener) => {
        this.authListeners.add(listener);
        return () => void this.authListeners.delete(listener);
      },
      signInAsGuest: unsupported,
      signInWithGoogle: unsupported,
      signInWithEmail: unsupported,
      linkGoogle: unsupported,
      linkEmail: unsupported,
      signOut: async () => this.signOut(),
      loadPlayer: async () => {
        this.playerLoads++;
        return PLAYER;
      },
      isUsernameFree: async () => true,
      call: async <A extends ApiAction>(action: A, request: ApiRequestOf<A>) => {
        this.calls.push(action);
        if (this.down) throw new BackendUnavailableError();
        const res = this.answer({ action, ...request } as ApiCall);
        if (this.loseAnswers) throw new BackendUnavailableError();
        return res as ApiResponse<ApiResponseOf<A>>;
      },
      online: {
        loadMatch: (id) => read(() => (this.match?.id === id ? this.view(this.match) : null)),
        loadOpenMatch: () =>
          read(() => (this.match?.result === 'pending' ? this.view(this.match) : null)),
        loadInvites: () =>
          read(() =>
            this.invites.filter((i) => i.expiresAt > performance.now()).map((i) => this.info(i)),
          ),
        watchMatch: (_id, onState, onStatus) => {
          const watcher = { onState, onStatus };
          this.matchWatchers.add(watcher);
          if (!this.deaf) queueMicrotask(() => onStatus?.(true));
          return () => void this.matchWatchers.delete(watcher);
        },
        watchUser: (onEvent) => {
          this.userWatchers.add(onEvent);
          return () => void this.userWatchers.delete(onEvent);
        },
      },
    };
  }
}

export function botTicket(): MatchTicket {
  return {
    matchId: 'bot-1',
    seed: 5,
    engineVersion: ENGINE_VERSION,
    botLevel: 'easy',
    botProfile: 'goblin-gustav',
    player: { deck: [...START_DECK], levels: {} },
  };
}
