/**
 * State of everything online: matchmaking, invitations and the turn clock (onlineTypes.ts,
 * D-099). The match itself runs in onlineMatch.ts and is shown through `useGameStore`.
 *
 * Every answer of the server may arrive after the player has moved on. `epoch` counts the
 * changes of what is going on; an answer that belongs to an older epoch is dropped.
 */
import { ENGINE_VERSION } from '@rumble-realms/engine';
import {
  normalizeInviteCode,
  QUEUE_POLL_MS,
  type ApiResponseOf,
  type InviteInfo,
} from '@rumble-realms/shared';
import { create } from 'zustand';
import { getBackend } from '../backend/index.ts';
import type { OnlineMatchView } from '../backend/types.ts';
import { useAccountStore } from './accountStore.ts';
import { HOSTING_READ_MS, LOBBY_READ_MS, RETRY_MS } from './config.ts';
import { saveJoinCode, takeJoinCode } from './joinLink.ts';
import { callOnline, inTime, type CallResult } from './onlineCall.ts';
import { startOnlineMatch, type OnlineMatch } from './onlineMatch.ts';
import type { OnlineErrorCode, OnlineState, OnlineStore } from './onlineTypes.ts';
import { isPageVisible, onPageReturn } from './pageEvents.ts';
import { useGameStore } from './store.ts';
import { createTimers } from './timers.ts';

export const IDLE_ONLINE: OnlineState = {
  available: false,
  phase: 'idle',
  searchSince: null,
  invite: null,
  challenges: [],
  openMatch: null,
  joinCode: null,
  error: null,
  kind: null,
  clock: null,
  connected: true,
  missed: { mine: 0, theirs: 0 },
  ending: null,
};

/** What belongs to the match on the screen. */
const NO_MATCH = {
  kind: IDLE_ONLINE.kind,
  clock: IDLE_ONLINE.clock,
  connected: IDLE_ONLINE.connected,
  missed: IDLE_ONLINE.missed,
  ending: IDLE_ONLINE.ending,
};

/** So many failed calls in a row end the search or the opening of a match. */
const MAX_FAILURES = 3;

/** One search. `cancelled`: leave the queue; `dead`: signed out, nothing matters any more. */
interface Search {
  cancelled: boolean;
  dead: boolean;
  /** Ends the pause between two calls. */
  wake: () => void;
  done: Promise<void>;
}

function openMatchOf(view: Pick<OnlineMatchView, 'ticket'>): NonNullable<OnlineState['openMatch']> {
  const { matchId, kind, names, me } = view.ticket;
  return { matchId, kind, opponentName: names[me === 0 ? 1 : 0] };
}

const userId = (): string | null => useAccountStore.getState().user?.id ?? null;
const hasServer = (): boolean => getBackend().online !== null;
/** Elo, games, packs or the open bot match have changed on the server. */
const reloadPlayer = (): void => void useAccountStore.getState().refresh();

export const useOnlineStore = create<OnlineStore>()((set, get) => {
  const timers = createTimers();
  let epoch = 0;
  /** Counts own changes to the lists of the lobby; a reading from before one is dropped, too. */
  let edits = 0;
  let search: Search | null = null;
  /** The match on the screen. */
  let running: OnlineMatch | null = null;
  /** An invitation is being opened (there is no phase for it). */
  let inviting = false;

  const lobbies = new Set<symbol>();
  let unwatchUser: (() => void) | null = null;
  let unreturn: (() => void) | null = null;
  let reading = false;
  let readAgain = false;

  /** Starts something new: older answers do not count any more. */
  function begin(change: Partial<OnlineState>): number {
    set({ error: null, ...change });
    return ++epoch;
  }

  /** Back to idle; with an error if there is one to show. */
  function idle(error: OnlineErrorCode | null = null): void {
    epoch++;
    set({ phase: 'idle', searchSince: null, invite: null, error });
    // A bot match the menu does not know yet: let it offer "resume".
    if (error === 'match_pending') reloadPlayer();
    follow();
  }

  // --- Opening a match --------------------------------------------------------------------

  /** Loads the match and puts it on the screen, whatever else was going on. */
  async function open(matchId: string): Promise<void> {
    if (running !== null || get().phase === 'opening') return;
    const online = getBackend().online;
    if (online === null) return;
    const mine = begin({ phase: 'opening', searchSince: null, invite: null });
    follow();
    for (let failures = 0; ; failures++) {
      let view: OnlineMatchView | null;
      try {
        view = await inTime(online.loadMatch(matchId));
      } catch {
        if (mine !== epoch) return;
        if (failures + 1 >= MAX_FAILURES) return idle('unavailable');
        await new Promise<void>((resolve) =>
          timers.set('open', RETRY_MS[failures] ?? 1000, resolve),
        );
        if (mine !== epoch) return;
        continue;
      }
      if (mine !== epoch) return;
      return view === null ? idle('match_not_found') : show(view);
    }
  }

  function show(view: OnlineMatchView): void {
    const online = getBackend().online;
    if (online === null) return;
    if (view.ticket.engineVersion !== ENGINE_VERSION) {
      idle('engine_mismatch');
      set({ openMatch: openMatchOf(view) });
      return;
    }
    if (useGameStore.getState().screen === 'battle') {
      // Never on top of a running (bot) battle; the menu offers it afterwards.
      idle();
      set({ openMatch: openMatchOf(view) });
      return;
    }
    let overRun: (() => void) | null = null;
    let match: OnlineMatch;
    try {
      match = startOnlineMatch({
        online,
        view,
        onStatus: (status) => set(status),
        onOver: () => overRun?.(),
      });
    } catch {
      idle('internal');
      set({ ...NO_MATCH, openMatch: openMatchOf(view) });
      return;
    }
    epoch++;
    running = match;
    set({
      phase: 'playing',
      searchSince: null,
      invite: null,
      openMatch: null,
      kind: view.ticket.kind,
      ...match.status,
    });
    useGameStore.getState().openOnlineMatch({
      matchId: view.ticket.matchId,
      session: match.session,
      isOver: () => match.over,
      onOver: (run) => {
        overRun = run;
      },
      onLeave: () => {
        match.stop();
        if (running !== match) return;
        running = null;
        epoch++;
        set({
          ...NO_MATCH,
          phase: 'idle',
          openMatch: match.over ? null : openMatchOf(view),
        });
        // Left before the end was shown and reported; the server has booked it already.
        if (match.over && match.session.getSnapshot().phase !== 'finished') reloadPlayer();
        follow();
      },
    });
    follow();
  }

  // --- Matchmaking --------------------------------------------------------------------------

  /** The match of an answer of the queue; true if there is one. */
  function found(answer: ApiResponseOf<'queue_poll'>): boolean {
    if (answer.state === 'waiting') return false;
    if (answer.state === 'matched') {
      void open(answer.matchId);
      return true;
    }
    idle();
    if (useGameStore.getState().screen !== 'battle') {
      useGameStore.getState().openBotMatch(answer.ticket);
    }
    reloadPlayer();
    return true;
  }

  async function runSearch(mine: Search): Promise<void> {
    let failures = 0;
    while (!mine.cancelled) {
      const res = await callOnline('queue_poll', { engineVersion: ENGINE_VERSION });
      if (mine.dead) return;
      if (res.ok) {
        failures = 0;
        if (found(res.data)) return;
      } else if (res.code !== 'unavailable' || ++failures >= MAX_FAILURES) {
        if (!mine.cancelled) idle(res.code);
        return;
      }
      if (mine.cancelled) break;
      await new Promise<void>((resolve) => {
        mine.wake = resolve;
        timers.set('queue', QUEUE_POLL_MS, resolve);
      });
      if (mine.dead) return;
    }
    // Cancelled. If this fails, the entry in the queue expires by itself.
    const left = await callOnline('queue_leave', {});
    if (!mine.dead && left.ok && left.data.matchId !== null) await open(left.data.matchId);
  }

  function killSearch(): void {
    if (search === null) return;
    search.dead = true;
    search.cancelled = true;
    timers.clear('queue');
    search.wake();
    search = null;
  }

  // --- Invitations --------------------------------------------------------------------------

  async function invite(friendId?: string): Promise<void> {
    if (get().phase !== 'idle' || inviting || !hasServer()) return;
    inviting = true;
    const mine = begin({});
    const res = await callOnline('invite_create', {
      engineVersion: ENGINE_VERSION,
      ...(friendId === undefined ? {} : { friendId }),
    });
    inviting = false;
    if (mine !== epoch) return;
    if (!res.ok) return idle(res.code);
    begin({ phase: 'hosting', invite: res.data.invite });
    follow();
    watchExpiry(res.data.invite);
  }

  // --- Lobby: open match, own invitation and challenges ---------------------------------------

  /** Keeps subscription and regular reading exactly as long as somebody needs them. */
  function follow(): void {
    const { phase } = get();
    const wanted = userId() !== null && hasServer() && (lobbies.size > 0 || phase === 'hosting');
    if (!wanted) {
      timers.clear('lobby');
      timers.clear('expiry');
      unwatchUser?.();
      unwatchUser = null;
      unreturn?.();
      unreturn = null;
      return;
    }
    unwatchUser ??=
      getBackend().online?.watchUser((event) => {
        if (event.kind === 'match' && get().phase === 'hosting') void open(event.matchId);
        else void readLobby();
      }) ?? null;
    unreturn ??= onPageReturn(() => void readLobby());
    scheduleLobby();
  }

  function scheduleLobby(): void {
    const { phase, invite: own } = get();
    const hosting = phase === 'hosting';
    timers.set('lobby', hosting ? HOSTING_READ_MS : LOBBY_READ_MS, () => {
      if (get().phase === 'hosting' || isPageVisible()) void readLobby();
      else scheduleLobby();
    });
    if (!hosting || own === null) timers.clear('expiry');
  }

  /** The own invitation ends here even if the server cannot be asked. */
  function watchExpiry(own: InviteInfo): void {
    timers.set('expiry', own.expiresMs, () => {
      if (get().phase !== 'hosting' || get().invite?.id !== own.id) return;
      void readLobby().then(() => {
        if (get().phase === 'hosting' && get().invite?.id === own.id) idle();
      });
    });
  }

  async function readLobby(): Promise<void> {
    if (reading) {
      readAgain = true;
      return;
    }
    const online = getBackend().online;
    if (online === null || userId() === null) return;
    reading = true;
    try {
      do {
        readAgain = false;
        const mine = epoch + edits;
        const user = userId();
        // In this order: an accepted invitation disappears in the same step the match appears.
        const invites = await inTime(online.loadInvites());
        const match = await inTime(online.loadOpenMatch());
        if (user !== userId()) break;
        if (mine === epoch + edits) applyLobby(user, invites, match);
      } while (readAgain);
    } catch {
      // No connection: the next reading comes soon.
    } finally {
      reading = false;
      if (unwatchUser !== null) scheduleLobby();
    }
  }

  function applyLobby(
    user: string | null,
    invites: InviteInfo[],
    match: OnlineMatchView | null,
  ): void {
    const { phase, openMatch } = get();
    const alive = invites.filter((i) => i.expiresMs > 0);
    const challenges = alive
      .filter((i) => i.toId === user && i.hostId !== user)
      // All challenges live equally long, so the newest has the most time left.
      .sort((a, b) => b.expiresMs - a.expiresMs);
    set({ challenges });
    if (phase !== 'idle' && phase !== 'hosting') return;

    if (match !== null && phase === 'hosting') {
      void open(match.ticket.matchId);
      return;
    }
    if (match === null && openMatch !== null) {
      // It ended while nobody was looking.
      set({ openMatch: null });
      reloadPlayer();
    } else if (match !== null && openMatch?.matchId !== match.ticket.matchId) {
      set({ openMatch: openMatchOf(match) });
    }

    const own = alive.find((i) => i.hostId === user) ?? null;
    if (own !== null && !inviting) {
      // Also after a restart of the app: the invitation is still open, so it is shown again.
      if (match === null) {
        set({ phase: 'hosting', invite: own });
        watchExpiry(own);
      }
    } else if (phase === 'hosting') {
      idle(); // declined or expired
    }
  }

  // --- Leaving --------------------------------------------------------------------------------

  function reset(): void {
    epoch++;
    if (search !== null) void callOnline('queue_leave', {});
    killSearch();
    inviting = false;
    if (running !== null) useGameStore.getState().backToMenu();
    timers.clearAll();
    saveJoinCode(null);
    set({ ...IDLE_ONLINE, available: hasServer() });
    unwatchUser?.();
    unwatchUser = null;
    follow();
  }

  // Another account or none: nothing of the old one may stay.
  useAccountStore.subscribe((state, before) => {
    const old = before.user?.id ?? null;
    const next = state.user?.id ?? null;
    if (old === next) return;
    if (old !== null) {
      // An invited player who goes back from the choice of a name to the sign-in stays invited.
      const code = before.player?.username === null ? get().joinCode : null;
      reset();
      if (code !== null) get().setJoinCode(code);
    } else if (lobbies.size > 0) {
      follow();
      void readLobby();
    }
  });

  const link = takeJoinCode();

  return {
    ...IDLE_ONLINE,
    available: hasServer(),
    joinCode: link.code,
    error: link.invalid ? 'invite_not_found' : null,

    async search() {
      if (get().phase !== 'idle' || inviting || !hasServer()) return;
      const { screen, starting } = useGameStore.getState();
      if (screen === 'battle' || starting) return;
      const before = search;
      const mine: Search = {
        cancelled: false,
        dead: false,
        wake: () => undefined,
        done: Promise.resolve(),
      };
      search = mine;
      begin({ phase: 'searching', searchSince: performance.now() });
      mine.done = (async () => {
        await before?.done; // it may still be leaving the queue
        if (!mine.dead && get().phase === 'searching') await runSearch(mine);
        if (search === mine) search = null;
      })();
      await mine.done;
    },

    async cancelSearch() {
      if (get().phase !== 'searching' || search === null) return;
      const mine = search;
      mine.cancelled = true;
      idle();
      timers.clear('queue');
      mine.wake();
      await mine.done;
    },

    challenge: (friendId) => invite(friendId),
    createLink: () => invite(),

    async cancelInvite() {
      const own = get().invite;
      if (get().phase !== 'hosting' || own === null) return;
      idle();
      const mine = epoch;
      const res = await callOnline('invite_cancel', { inviteId: own.id });
      if (mine !== epoch || res.ok) return;
      // Too late, somebody may have accepted it: then the match is on.
      if (res.code !== 'invite_not_found') return set({ error: res.code });
      try {
        const match = await inTime(getBackend().online?.loadOpenMatch() ?? Promise.resolve(null));
        if (mine === epoch && match !== null) await open(match.ticket.matchId);
      } catch {
        // The lobby finds it later.
      }
    },

    async accept(input) {
      const { phase } = get();
      if ((phase !== 'idle' && phase !== 'hosting') || inviting || !hasServer()) return;
      const before = { phase, invite: get().invite };
      const mine = begin({ phase: 'joining' });
      if (get().joinCode !== null && normalizeInviteCode(input) === get().joinCode) {
        get().setJoinCode(null);
      }
      const code = normalizeInviteCode(input);
      const res: CallResult<ApiResponseOf<'invite_accept'>> =
        code === null
          ? { ok: false, code: 'invite_not_found' }
          : await callOnline('invite_accept', { engineVersion: ENGINE_VERSION, code });
      if (mine !== epoch) return;
      if (res.ok) return open(res.data.matchId);
      idle(res.code);
      if (before.phase === 'hosting') set(before);
      follow();
      void readLobby(); // the challenge may be gone, or the match exists after all
    },

    async decline(inviteId) {
      set((s) => ({ error: null, challenges: s.challenges.filter((c) => c.id !== inviteId) }));
      edits++;
      const res = await callOnline('invite_cancel', { inviteId });
      if (res.ok || res.code === 'invite_not_found') return;
      set({ error: res.code });
      void readLobby();
    },

    async resume() {
      const { openMatch, phase } = get();
      if (openMatch !== null && phase === 'idle') await open(openMatch.matchId);
    },

    async giveUp() {
      if (running !== null) {
        const match = running;
        set({ error: null });
        const res = await match.forfeit();
        if (!res.ok && running === match) set({ error: res.code });
        return;
      }
      const { openMatch, phase } = get();
      if (openMatch === null || phase !== 'idle') return;
      const { matchId } = openMatch;
      set({ error: null });
      const res = await callOnline('match_forfeit', { matchId });
      // engine_mismatch: the server has closed a match that nobody can play on.
      if (res.ok || res.code === 'match_not_found' || res.code === 'engine_mismatch') {
        edits++;
        if (get().openMatch?.matchId === matchId) set({ openMatch: null });
        await useAccountStore.getState().refresh();
      } else {
        set({ error: res.code });
      }
    },

    setJoinCode(input) {
      const code = input === null ? null : normalizeInviteCode(input);
      saveJoinCode(code);
      set({
        joinCode: code,
        ...(input !== null && code === null ? { error: 'invite_not_found' } : {}),
      });
    },

    clearError: () => set({ error: null }),

    watchLobby() {
      const me = Symbol('lobby');
      lobbies.add(me);
      set({ available: hasServer() });
      follow();
      void readLobby();
      return () => {
        if (lobbies.delete(me)) follow();
      };
    },

    reset,
  };
});
