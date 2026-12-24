import { REPORT_RETRIES, REPORT_RETRY_MS, START_DECK } from './config.ts';
import { BackendUnavailableError, type Backend } from '../backend/types.ts';
import { createLocalBackend } from '../backend/local.ts';
import { setBackendForTests } from '../backend/index.ts';
import { ARENAS } from '@rumble-realms/engine';
import {
  arenaForElo,
  type ApiAction,
  type ApiRequestOf,
  type ApiResponse,
  type ApiResponseOf,
} from '@rumble-realms/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StateStorage } from 'zustand/middleware';
import { resetAccountStoreForTests, useAccountStore } from './accountStore.ts';
import { useBattleSpeed } from './battleSpeed.ts';
import { useBotStore } from './botStore.ts';
import { loadPendingMatch } from './pendingMatch.ts';
import { useGameStore } from './store.ts';
import type { GameSession } from './types.ts';

function memoryStorage(): StateStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

interface Net {
  /** Every call fails with BackendUnavailableError while true. */
  down: boolean;
  /** Overrides the answer of an action. */
  reply: Partial<Record<ApiAction, ApiResponse<never>>>;
  /** Changes the picks of report_match on the way (a manipulated client). */
  tamper?: (picks: number[]) => number[];
  calls: ApiAction[];
  /** Clock of the server. The tests play in no time, so it is set forward before a report. */
  clock: { ms: number };
}

/** Longer than playing any match takes. */
const PLAY_MS = 10 * 60_000;

/** A local backend (the real server code) behind a switchable network. */
function flaky(net: Net): Backend {
  const inner = createLocalBackend(memoryStorage(), () => net.clock.ms);
  return {
    ...inner,
    mode: inner.mode,
    authMethods: inner.authMethods,
    getUser: () => inner.getUser(),
    checkSession: () => inner.checkSession(),
    onAuthChange: (l) => inner.onAuthChange(l),
    signInAsGuest: () => inner.signInAsGuest(),
    loadPlayer: () => inner.loadPlayer(),
    async call<A extends ApiAction>(
      action: A,
      request: ApiRequestOf<A>,
    ): Promise<ApiResponse<ApiResponseOf<A>>> {
      net.calls.push(action);
      if (net.down) throw new BackendUnavailableError();
      const forced = net.reply[action];
      if (forced) return forced as ApiResponse<ApiResponseOf<A>>;
      if (action === 'report_match' && net.tamper) {
        const r = request as ApiRequestOf<'report_match'>;
        return inner.call(action, { ...r, picks: net.tamper(r.picks) } as ApiRequestOf<A>);
      }
      return inner.call(action, request);
    },
  };
}

/** Plays the session to its end (slot 0 for the human, 250 ms frames). */
function playOut(session: GameSession, playMs = PLAY_MS): void {
  net.clock.ms += playMs;
  for (let i = 0; i < 200_000 && session.getSnapshot().phase !== 'finished'; i++) {
    const snap = session.getSnapshot();
    if (snap.phase === 'draft' && snap.turn === 0) session.play(0);
    else session.advance(250);
  }
}

/** Plays until `n` picks exist. */
function playPicks(session: GameSession, n: number): void {
  for (let i = 0; i < 200_000 && session.picks.length < n; i++) {
    const snap = session.getSnapshot();
    if (snap.phase === 'draft' && snap.turn === 0) session.play(0);
    else session.advance(250);
  }
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

let net: Net;
let memory: Map<string, string>;

beforeEach(async () => {
  useBattleSpeed.setState({ speed: 1 });
  memory = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
  net = { down: false, reply: {}, calls: [], clock: { ms: Date.UTC(2026, 11, 24) } };
  const backend = flaky(net);
  setBackendForTests(backend);
  resetAccountStoreForTests();
  await backend.signInAsGuest();
  await backend.call('set_username', { username: 'Anna_1' });
  await useAccountStore.getState().init();
  net.calls.length = 0;
  useBotStore.setState({ level: 'easy' });
  useGameStore.getState().backToMenu();
});

afterEach(() => {
  useGameStore.getState().backToMenu();
  setBackendForTests(null);
  resetAccountStoreForTests();
  vi.unstubAllGlobals();
});

describe('game store', () => {
  it('starts on the menu', () => {
    const s = useGameStore.getState();
    expect(s.screen).toBe('menu');
    expect(s.session).toBeNull();
    expect(s.snapshot).toBeNull();
    expect(s.starting).toBe(false);
    expect(s.startError).toBeNull();
    expect(s.report.state).toBe('idle');
  });

  it('fixes the arena when the match opens, whatever the Elo does afterwards', async () => {
    const account = useAccountStore.getState();
    const player = account.player;
    if (player === null) throw new Error('no player');
    const highElo = ARENAS[ARENAS.length - 1]?.minElo ?? 0;
    expect(arenaForElo(highElo)).toBeGreaterThan(arenaForElo(player.elo));
    await useGameStore.getState().startMatch();
    const arena = useGameStore.getState().arena;
    expect(arena).toBe(arenaForElo(player.elo));
    // Back in the menu with the ticket of the open match.
    await useAccountStore.getState().refresh();
    const fresh = useAccountStore.getState().player;
    const ticket = fresh?.pendingMatch;
    if (fresh === null || ticket === null || ticket === undefined) throw new Error('no ticket');
    // The server books a win: the account's Elo jumps, the backdrop of the shown match stays.
    useAccountStore.setState({ player: { ...fresh, elo: highElo } });
    expect(useGameStore.getState().arena).toBe(arena);
    // A match that opens now takes the new Elo.
    useGameStore.getState().backToMenu();
    useGameStore.getState().openBotMatch(ticket);
    expect(useGameStore.getState().arena).toBe(arenaForElo(highElo));
  });

  it('startMatch takes a ticket, opens the battle and follows the session', async () => {
    useBotStore.setState({ level: 'medium' });
    await useGameStore.getState().startMatch();
    const s = useGameStore.getState();
    expect(s.screen).toBe('battle');
    expect(s.starting).toBe(false);
    expect(s.snapshot).toBe(s.session?.getSnapshot());
    expect(s.snapshot?.players[0].name).toBe('Anna_1');
    expect(s.snapshot?.players[0].deck).toEqual(START_DECK);
    expect(s.snapshot?.players[1].isBot).toBe(true);
    expect(net.calls).toEqual(['create_match']);

    s.setSpeed(2);
    expect(useGameStore.getState().snapshot?.speed).toBe(2);
    // The ticket is saved so that the match survives a restart.
    const matchId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    expect(matchId).not.toBe('');
    expect(loadPendingMatch(matchId)).toEqual([]);
  });

  it('saves every pick for resuming', async () => {
    await useGameStore.getState().startMatch();
    const session = useGameStore.getState().session as GameSession;
    const matchId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    playPicks(session, 4);
    expect(loadPendingMatch(matchId)).toEqual([...session.picks]);
  });

  it('a failed start shows the error and keeps the screen', async () => {
    net.down = true;
    await useGameStore.getState().startMatch();
    let s = useGameStore.getState();
    expect(s.screen).toBe('menu');
    expect(s.session).toBeNull();
    expect(s.startError).toBe('unavailable');
    expect(s.starting).toBe(false);

    net.down = false;
    net.reply.create_match = { ok: false, error: { code: 'engine_mismatch' } };
    await useGameStore.getState().startMatch();
    s = useGameStore.getState();
    expect(s.startError).toBe('engine_mismatch');
    expect(s.screen).toBe('menu');

    net.reply = {};
    await useGameStore.getState().startMatch();
    s = useGameStore.getState();
    expect(s.startError).toBeNull();
    expect(s.screen).toBe('battle');
  });

  it('reports a finished match automatically and books it', async () => {
    await useGameStore.getState().startMatch();
    const matchId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    const session = useGameStore.getState().session as GameSession;
    const gamesBefore = useAccountStore.getState().player?.gamesPlayed ?? 0;
    playOut(session);
    expect(useGameStore.getState().report.state).toBe('sending');
    await flush();
    const { report } = useGameStore.getState();
    expect(report.state).toBe('done');
    expect(report.result?.outcome).toBe(
      session.getSnapshot().winner === 0
        ? 'win'
        : session.getSnapshot().winner === 'draw'
          ? 'draw'
          : 'loss',
    );
    expect(net.calls.filter((c) => c === 'report_match')).toHaveLength(1);
    expect(loadPendingMatch(matchId)).toBeNull();
    expect(useAccountStore.getState().player?.gamesPlayed).toBe(gamesBefore + 1);
    expect(useAccountStore.getState().player?.pendingMatch).toBeNull();
  });

  it('keeps the match after "no network" and reports again with retryReport', async () => {
    await useGameStore.getState().startMatch();
    const matchId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    const session = useGameStore.getState().session as GameSession;
    net.down = true;
    playOut(session);
    await flush();
    let s = useGameStore.getState();
    expect(s.report).toEqual({ state: 'failed', result: null, error: 'unavailable' });
    expect(loadPendingMatch(matchId)).not.toBeNull();

    net.down = false;
    const first = s.retryReport();
    void s.retryReport(); // never twice at the same time
    await first;
    await flush();
    s = useGameStore.getState();
    expect(s.report.state).toBe('done');
    expect(net.calls.filter((c) => c === 'report_match')).toHaveLength(2);
    expect(loadPendingMatch(matchId)).toBeNull();
  });

  it('repeats a report by itself that the server wants later', async () => {
    await useGameStore.getState().startMatch();
    vi.useFakeTimers();
    try {
      playOut(useGameStore.getState().session as GameSession, 0);
      await vi.advanceTimersByTimeAsync(0);
      const reports = () => net.calls.filter((c) => c === 'report_match').length;
      // The real server code answers report_too_early; the player only sees "saving".
      expect(reports()).toBe(1);
      expect(useGameStore.getState().report.state).toBe('sending');
      net.reply.report_match = { ok: false, error: { code: 'rate_limited' } };
      await vi.advanceTimersByTimeAsync(REPORT_RETRY_MS);
      expect(reports()).toBe(2);
      expect(useGameStore.getState().report.state).toBe('sending');
      net.reply = {};
      net.clock.ms += PLAY_MS;
      await vi.advanceTimersByTimeAsync(REPORT_RETRY_MS);
      expect(reports()).toBe(3);
      expect(useGameStore.getState().report.state).toBe('done');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops repeating after a while, or at once when the match is left', async () => {
    await useGameStore.getState().startMatch();
    const matchId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    vi.useFakeTimers();
    try {
      playOut(useGameStore.getState().session as GameSession, 0);
      await vi.advanceTimersByTimeAsync(REPORT_RETRY_MS * (REPORT_RETRIES + 3));
      const reports = () => net.calls.filter((c) => c === 'report_match').length;
      expect(reports()).toBe(1 + REPORT_RETRIES);
      expect(useGameStore.getState().report).toMatchObject({
        state: 'failed',
        error: 'report_too_early',
      });
      expect(loadPendingMatch(matchId)).not.toBeNull();

      void useGameStore.getState().retryReport();
      await vi.advanceTimersByTimeAsync(0);
      expect(reports()).toBe(2 + REPORT_RETRIES);
      useGameStore.getState().backToMenu();
      await vi.advanceTimersByTimeAsync(REPORT_RETRY_MS * 3);
      expect(reports()).toBe(2 + REPORT_RETRIES);
      expect(useGameStore.getState().report.state).toBe('idle');
      expect(loadPendingMatch(matchId)).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a rejected report is final: failed with the code, saved match deleted', async () => {
    await useGameStore.getState().startMatch();
    const matchId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    net.reply.report_match = { ok: false, error: { code: 'match_rejected' } };
    playOut(useGameStore.getState().session as GameSession);
    await flush();
    expect(useGameStore.getState().report).toEqual({
      state: 'failed',
      result: null,
      error: 'match_rejected',
    });
    expect(loadPendingMatch(matchId)).toBeNull();
  });

  it('a broken report counts as a loss: the profile is read again', async () => {
    const before = useAccountStore.getState().player;
    if (!before) throw new Error('no player');
    await useGameStore.getState().startMatch();
    const matchId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    expect(matchId).not.toBe('');
    // One pick after the end: the real server code rejects it with 'leftover'.
    net.tamper = (picks) => [...picks, 0];
    playOut(useGameStore.getState().session as GameSession);
    await flush();
    expect(useGameStore.getState().report).toEqual({
      state: 'failed',
      result: null,
      error: 'match_rejected',
      detail: 'leftover',
    });
    expect(loadPendingMatch(matchId)).toBeNull();
    const after = useAccountStore.getState().player;
    expect(after?.pendingMatch).toBeNull();
    expect(after?.gamesPlayed).toBe(before.gamesPlayed + 1);
    expect(after?.elo).toBeLessThan(before.elo);
    expect(after?.gold).toBe(before.gold);
  });

  it('resumes with the saved picks of the same match', async () => {
    await useGameStore.getState().startMatch();
    const first = useGameStore.getState().session as GameSession;
    const matchId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    playPicks(first, 5);
    const picks = [...first.picks];
    useGameStore.getState().backToMenu();
    expect(useGameStore.getState().screen).toBe('menu');
    // Still open: on the server and in the browser.
    expect(useAccountStore.getState().player?.pendingMatch?.matchId).toBe(matchId);
    expect(loadPendingMatch(matchId)).toEqual(picks);

    await useGameStore.getState().startMatch('resume');
    const s = useGameStore.getState();
    expect(s.screen).toBe('battle');
    expect(s.session).not.toBe(first);
    expect(s.session?.picks.slice(0, picks.length)).toEqual(picks);
    expect(useAccountStore.getState().player?.pendingMatch?.matchId).toBe(matchId);
  });

  it('resumes from the start if the saved picks belong to another match', async () => {
    await useGameStore.getState().startMatch();
    const matchId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    playPicks(useGameStore.getState().session as GameSession, 3);
    useGameStore.getState().backToMenu();
    memory.clear();
    await useGameStore.getState().startMatch('resume');
    expect(useAccountStore.getState().player?.pendingMatch?.matchId).toBe(matchId);
    expect(useGameStore.getState().session?.picks).toEqual([]);
  });

  it('forfeit starts a new match and ignores the old picks', async () => {
    await useGameStore.getState().startMatch();
    const oldId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    playPicks(useGameStore.getState().session as GameSession, 3);
    useGameStore.getState().backToMenu();
    await useGameStore.getState().startMatch('forfeit');
    const newId = useAccountStore.getState().player?.pendingMatch?.matchId ?? '';
    expect(newId).not.toBe(oldId);
    expect(useGameStore.getState().session?.picks).toEqual([]);
    expect(useGameStore.getState().screen).toBe('battle');
  });

  it('keeps the tab and goes back to the battle tab on backToMenu', () => {
    useGameStore.getState().setTab('deck');
    expect(useGameStore.getState().tab).toBe('deck');
    useGameStore.getState().setTab('profile');
    expect(useGameStore.getState().tab).toBe('profile');
    useGameStore.getState().backToMenu();
    expect(useGameStore.getState().tab).toBe('battle');
  });

  it('backToMenu detaches and clears', async () => {
    await useGameStore.getState().startMatch();
    const session = useGameStore.getState().session;
    useGameStore.getState().backToMenu();
    const s = useGameStore.getState();
    expect(s.screen).toBe('menu');
    expect(s.session).toBeNull();
    expect(s.snapshot).toBeNull();
    session?.setSpeed(2);
    expect(useGameStore.getState().snapshot).toBeNull();
  });

  it('a new match replaces the old one and ignores the old session', async () => {
    await useGameStore.getState().startMatch('forfeit');
    const first = useGameStore.getState().session;
    await useGameStore.getState().startMatch('forfeit');
    const second = useGameStore.getState().session;
    expect(second).not.toBe(first);
    first?.setSpeed(2);
    expect(useGameStore.getState().snapshot?.speed).toBe(1);
  });

  it('one worker per match against a slow bot, ended when the match leaves the screen', async () => {
    const workers: { terminate: ReturnType<typeof vi.fn> }[] = [];
    vi.stubGlobal(
      'Worker',
      class {
        terminate = vi.fn();
        postMessage = vi.fn();
        constructor() {
          workers.push(this);
        }
      },
    );
    const ended = (): number[] => workers.map((w) => w.terminate.mock.calls.length);
    await useGameStore.getState().startMatch();
    expect(workers).toHaveLength(0); // easy
    useBotStore.setState({ level: 'hard' });
    await useGameStore.getState().startMatch('forfeit');
    expect(ended()).toEqual([0]);
    // Replaced by the next match, then left for the menu.
    await useGameStore.getState().startMatch('forfeit');
    expect(ended()).toEqual([1, 0]);
    useGameStore.getState().backToMenu();
    expect(ended()).toEqual([1, 1]);
  });

  it('startMatch uses a bot of the chosen level', async () => {
    useBotStore.setState({ level: 'hard' });
    await useGameStore.getState().startMatch();
    const ticket = useAccountStore.getState().player?.pendingMatch;
    expect(ticket?.botLevel).toBe('hard');
  });
});
