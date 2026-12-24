import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Backend } from '../backend/types.ts';
import { setBackendForTests } from '../backend/index.ts';
import { fakeBackend, fakeOnline, fakePlayer } from '../ui/fakes.ts';
import { resetAccountStoreForTests } from './accountStore.ts';
import { PENDING_MATCH_KEY } from './pendingMatch.ts';
import { useGameStore } from './store.ts';
import {
  onlineBusy,
  TUTORIAL_STORAGE_KEY,
  tutorialDue,
  useTutorialStore,
} from './tutorialStore.ts';

const newcomer = fakePlayer({ userId: 'new', gamesPlayed: 0 });

let memory: Map<string, string>;
const call = vi.fn<Backend['call']>();

beforeEach(() => {
  memory = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
  call.mockReset();
  setBackendForTests(fakeBackend({ call }));
  resetAccountStoreForTests();
  useTutorialStore.setState({ stages: {}, replay: false });
  useGameStore.getState().backToMenu();
});

afterEach(() => {
  useGameStore.getState().backToMenu();
  setBackendForTests(null);
  resetAccountStoreForTests();
  vi.unstubAllGlobals();
});

describe('tutorialDue', () => {
  it('only for players without a game who have not had it yet', () => {
    expect(tutorialDue(newcomer, undefined, false)).toBe(true);
    expect(tutorialDue(newcomer, 'fight', false)).toBe(false);
    expect(tutorialDue(newcomer, 'done', false)).toBe(false);
    expect(tutorialDue(fakePlayer({ gamesPlayed: 1 }), undefined, false)).toBe(false);
  });

  it('waits while an invitation is open', () => {
    expect(tutorialDue(newcomer, undefined, true)).toBe(false);
  });

  it('an invitation link, an online match or its error message go first', () => {
    const idle = fakeOnline();
    expect(onlineBusy(idle)).toBe(false);
    expect(onlineBusy({ ...idle, joinCode: 'ABCD2345' })).toBe(true);
    expect(onlineBusy({ ...idle, phase: 'joining' })).toBe(true);
    expect(onlineBusy({ ...idle, openMatch: {} as never })).toBe(true);
    expect(onlineBusy({ ...idle, error: 'invite_not_found' })).toBe(true);
    // Local mode has no server that could ever answer the invitation.
    expect(onlineBusy({ ...idle, available: false, joinCode: 'ABCD2345' })).toBe(false);
  });

  it('not on top of an open first match', () => {
    const pendingMatch = { matchId: 'm' } as never;
    expect(tutorialDue({ ...newcomer, pendingMatch }, undefined, false)).toBe(false);
  });
});

describe('tutorial store', () => {
  const store = () => useTutorialStore.getState();
  const game = () => useGameStore.getState();

  function playOut(): void {
    const session = game().session;
    for (let i = 0; i < 20_000 && game().snapshot?.phase !== 'finished'; i++) {
      if (game().snapshot?.turn === 0) game().play(0);
      session?.advance(250);
    }
  }

  it('opens the practice fight as a battle that nobody hears of', () => {
    store().start(newcomer);
    expect(game().screen).toBe('battle');
    expect(game().tutorial).toBe(true);
    expect(game().snapshot?.lives).toEqual([4, 2]);
    playOut();
    expect(game().snapshot?.phase).toBe('finished');
    expect(game().snapshot?.winner).toBe(0);
    expect(game().report.state).toBe('idle');
    expect(call).not.toHaveBeenCalled();
    expect(memory.has(PENDING_MATCH_KEY)).toBe(false);
  });

  it('goes on with the hints, then it is over; saved per account', () => {
    store().start(newcomer);
    store().endFight('new');
    expect(game().screen).toBe('menu');
    expect(game().tutorial).toBe(false);
    expect(store().stages).toEqual({ new: 'fight' });
    store().finish('new');
    expect(store().stages).toEqual({ new: 'done' });
    expect(store().stages['other']).toBeUndefined();
    expect(memory.get(TUTORIAL_STORAGE_KEY)).toContain('"new":"done"');
  });

  it('leaves no trace if the page is closed in the middle of the fight', () => {
    store().start(newcomer);
    expect(store().stages).toEqual({});
  });

  it('a replay ends in the profile, without hints', () => {
    store().finish('new');
    store().start(newcomer, true);
    store().endFight('new');
    expect(store().stages).toEqual({ new: 'done' });
    expect(store().replay).toBe(false);
    expect(game().tab).toBe('profile');
  });

  it('never replaces a battle that is on the screen', () => {
    store().start(newcomer);
    const { session } = game();
    store().start(newcomer);
    expect(game().session).toBe(session);
  });

  it('lets the player into the menu if the practice fight cannot be opened', () => {
    const broken = {
      ...newcomer,
      get username(): string {
        throw new Error('no session');
      },
    };
    store().start(broken);
    expect(game().screen).toBe('menu');
    expect(store().stages).toEqual({ new: 'done' });
  });

  it('ignores broken saved data', async () => {
    memory.set(
      TUTORIAL_STORAGE_KEY,
      JSON.stringify({ state: { stages: { a: 'done', b: 7, c: 'fight' } }, version: 1 }),
    );
    await useTutorialStore.persist.rehydrate();
    expect(store().stages).toEqual({ a: 'done', c: 'fight' });
    memory.set(TUTORIAL_STORAGE_KEY, JSON.stringify({ state: { stages: 'x' }, version: 1 }));
    await useTutorialStore.persist.rehydrate();
    expect(store().stages).toEqual({});
  });
});
