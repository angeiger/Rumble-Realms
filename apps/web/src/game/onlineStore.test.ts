import { QUEUE_POLL_MS } from '@rumble-realms/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setBackendForTests } from '../backend/index.ts';
import { resetAccountStoreForTests, useAccountStore } from './accountStore.ts';
import { HOSTING_READ_MS, LOBBY_READ_MS } from './config.ts';
import { botTicket, FakeServer, ME, OTHER } from './fakeOnline.ts';
import { loadJoinCode } from './joinLink.ts';
import { useOnlineStore } from './onlineStore.ts';
import { useGameStore } from './store.ts';
import type { GameSession } from './types.ts';

let server: FakeServer;
/** Stands for the menu: watches the lobby while the battle is not on the screen. */
let leaveMenu: () => void;

const store = () => useOnlineStore.getState();
const game = () => useGameStore.getState();
const pass = async (ms: number): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
};

beforeEach(async () => {
  vi.useFakeTimers();
  const memory = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
  server = new FakeServer();
  setBackendForTests(server.backend());
  store().reset();
  await useAccountStore.getState().init();
  leaveMenu = () => undefined;
});

afterEach(async () => {
  leaveMenu();
  game().backToMenu();
  store().reset();
  await pass(11_000); // calls on their way give up at the latest now
  expect(vi.getTimerCount()).toBe(0);
  expect(server.matchWatchers.size).toBe(0);
  expect(server.userWatchers.size).toBe(0);
  resetAccountStoreForTests();
  setBackendForTests(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function enterMenu(): Promise<void> {
  leaveMenu();
  leaveMenu = store().watchLobby();
  await pass(1);
}

function expectPlaying(): void {
  expect(store().phase).toBe('playing');
  expect(store().openMatch).toBeNull();
  expect(game().screen).toBe('battle');
  expect(
    game()
      .session?.getSnapshot()
      .players.every((p) => !p.isBot),
  ).toBe(true);
}

/** Plays the match on the screen until the app has reported it. */
async function playOut(): Promise<void> {
  for (let i = 0; i < 20_000 && game().report.state === 'idle'; i++) {
    const session = game().session as GameSession;
    if (session.getSnapshot().offer !== null) game().play(0);
    const m = server.match;
    if (m !== null && performance.now() >= m.draftAt) server.opponentPicks();
    session.advance(200);
    await pass(200);
  }
}

describe('search', () => {
  it('waits, finds an opponent and opens the match', async () => {
    const match = server.createMatch(1);
    server.queue = [
      { state: 'waiting', waitedMs: 0 },
      { state: 'waiting', waitedMs: 2000 },
      { state: 'matched', matchId: match.id },
    ];
    void store().search();
    expect(store()).toMatchObject({ phase: 'searching', searchSince: performance.now() });
    await pass(QUEUE_POLL_MS + 10);
    expect(server.count('queue_poll')).toBe(2);
    expect(store().phase).toBe('searching');
    await pass(QUEUE_POLL_MS);
    expectPlaying();
    expect(store()).toMatchObject({ kind: 'ranked', searchSince: null });
    expect(game().snapshot?.me).toBe(1);
  });

  it('opens a bot match when nobody is there', async () => {
    server.queue = [{ state: 'bot', ticket: botTicket() }];
    const { playerLoads } = server;
    await store().search();
    await pass(1);
    expect(store().phase).toBe('idle');
    expect(game().screen).toBe('battle');
    expect(game().snapshot?.players[1].isBot).toBe(true);
    expect(server.playerLoads).toBe(playerLoads + 1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancelling leaves the queue', async () => {
    void store().search();
    await pass(500);
    await store().cancelSearch();
    expect(store()).toMatchObject({ phase: 'idle', searchSince: null, error: null });
    expect(server.count('queue_leave')).toBe(1);
    await pass(10_000);
    expect(server.count('queue_poll')).toBe(1);
  });

  it('an opponent found while cancelling: the match is on', async () => {
    void store().search();
    await pass(500);
    server.leave = { matchId: server.createMatch(0).id };
    await store().cancelSearch();
    expectPlaying();
  });

  it('a new search right after cancelling waits for the old one', async () => {
    void store().search();
    await pass(500);
    void store().cancelSearch();
    void store().search();
    await pass(100);
    expect(store().phase).toBe('searching');
    expect(server.calls).toEqual(['queue_poll', 'queue_leave', 'queue_poll']);
  });

  it('survives a short break and gives up after a longer one', async () => {
    void store().search();
    await pass(100);
    server.down = true;
    await pass(QUEUE_POLL_MS);
    server.down = false;
    await pass(QUEUE_POLL_MS);
    expect(store().phase).toBe('searching');
    server.down = true;
    await pass(3 * QUEUE_POLL_MS);
    expect(store()).toMatchObject({ phase: 'idle', error: 'unavailable' });
  });

  it('shows why there is no search', async () => {
    server.errors.queue_poll = 'match_pending';
    const { playerLoads } = server;
    await store().search();
    await pass(1);
    expect(store()).toMatchObject({ phase: 'idle', error: 'match_pending' });
    expect(server.playerLoads).toBe(playerLoads + 1);
    store().clearError();
    expect(store().error).toBeNull();
  });
});

describe('own invitation', () => {
  it('accepted: the event opens the match', async () => {
    await enterMenu();
    await store().challenge(OTHER);
    expect(store()).toMatchObject({ phase: 'hosting', invite: { toId: OTHER, toName: 'Ben' } });
    expect(server.userWatchers.size).toBe(1);
    const match = server.createMatch(0, 11, 'friendly');
    server.notify({ kind: 'match', matchId: match.id });
    await pass(1);
    expectPlaying();
    expect(store()).toMatchObject({ kind: 'friendly', invite: null });
  });

  it('accepted without an event: found by asking', async () => {
    server.deaf = true;
    await store().createLink();
    expect(store().invite?.toId).toBeNull();
    server.createMatch(0, 11, 'friendly');
    await pass(HOSTING_READ_MS + 10);
    expectPlaying();
  });

  it('declined: back to idle', async () => {
    await store().challenge(OTHER);
    server.invites = [];
    server.notify({ kind: 'invite' });
    await pass(1);
    expect(store()).toMatchObject({ phase: 'idle', invite: null });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('expired: back to idle, even without a connection', async () => {
    await store().challenge(OTHER);
    await pass(59_000);
    expect(store().phase).toBe('hosting');
    await pass(1500);
    expect(store()).toMatchObject({ phase: 'idle', invite: null });

    await store().challenge(OTHER);
    server.down = true;
    await pass(60_500);
    expect(store().phase).toBe('idle');
  });

  it('gets a new object with the remaining time whenever it is read again', async () => {
    await store().challenge(OTHER);
    const first = store().invite;
    await pass(HOSTING_READ_MS - 100);
    expect(store().invite).toBe(first);
    await pass(200);
    expect(store().invite).not.toBe(first);
    expect(store().invite?.id).toBe(first?.id);
    expect(store().invite?.expiresMs).toBeLessThan(55_100);
  });

  it('withdrawing it, or finding out that it was accepted just now', async () => {
    await store().createLink();
    await store().cancelInvite();
    expect(store()).toMatchObject({ phase: 'idle', invite: null, error: null });
    expect(server.invites).toEqual([]);

    await store().createLink();
    server.createMatch(0, 11, 'friendly');
    await store().cancelInvite();
    expectPlaying();
  });

  it('an open invitation is shown again after a restart', async () => {
    server.addInvite(ME, null);
    await enterMenu();
    expect(store()).toMatchObject({ phase: 'hosting', invite: { hostId: ME } });
  });

  it('shows why it was not possible', async () => {
    server.errors.invite_create = 'player_not_found';
    await store().challenge('nobody');
    expect(store()).toMatchObject({ phase: 'idle', error: 'player_not_found' });
  });
});

describe('invitations of others', () => {
  it('lists challenges, newest first, and accepts one', async () => {
    server.addInvite(OTHER, ME, 40_000, 'AAAAAAAA');
    await enterMenu();
    expect(store().challenges.map((c) => c.code)).toEqual(['AAAAAAAA']);
    server.addInvite('u3', ME, 60_000, 'BBBBBBBB');
    server.notify({ kind: 'invite' });
    await pass(1);
    expect(store().challenges.map((c) => c.code)).toEqual(['BBBBBBBB', 'AAAAAAAA']);
    await store().accept('BBBBBBBB');
    expectPlaying();
  });

  it('declines one', async () => {
    const invite = server.addInvite(OTHER, ME);
    await enterMenu();
    await store().decline(invite.id);
    expect(store()).toMatchObject({ challenges: [], error: null });
    expect(server.invites).toEqual([]);
  });

  it('an unknown code is an error; an own invitation stays open', async () => {
    await store().accept('ZZZZ-ZZZZ');
    expect(store()).toMatchObject({ phase: 'idle', error: 'invite_not_found' });
    await store().accept('?');
    expect(store().error).toBe('invite_not_found');
    expect(server.count('invite_accept')).toBe(1);

    await store().createLink();
    const own = store().invite;
    server.errors.invite_accept = 'opponent_busy';
    const accepting = store().accept('ZZZZZZZZ');
    expect(store().phase).toBe('joining');
    await accepting;
    expect(store()).toMatchObject({ phase: 'hosting', error: 'opponent_busy' });
    expect(store().invite?.id).toBe(own?.id);
  });

  it('keeps the code of a link until it is used, like the menu does it', async () => {
    server.addInvite(OTHER, null, 60_000, 'ABCDEFGH');
    store().setJoinCode('abcd-efgh');
    expect(store().joinCode).toBe('ABCDEFGH');
    expect(loadJoinCode()).toBe('ABCDEFGH');
    store().setJoinCode(null);
    await store().accept('ABCDEFGH');
    expectPlaying();
    expect(loadJoinCode()).toBeNull();
  });
});

describe('lobby', () => {
  it('reads regularly, only while it is watched and visible', async () => {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('document', doc);
    await enterMenu();
    const { reads } = server;
    await pass(LOBBY_READ_MS + 10);
    expect(server.reads).toBe(reads + 2);
    doc.visibilityState = 'hidden';
    await pass(3 * LOBBY_READ_MS);
    expect(server.reads).toBe(reads + 2);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    await pass(1);
    expect(server.reads).toBe(reads + 4);
    leaveMenu();
    expect(vi.getTimerCount()).toBe(0);
    expect(server.userWatchers.size).toBe(0);
  });

  it('never has more than one subscription (React mounts effects twice)', async () => {
    const first = store().watchLobby();
    first();
    await enterMenu();
    const other = store().watchLobby();
    first();
    expect(server.userWatchers.size).toBe(1);
    other();
    expect(server.userWatchers.size).toBe(1);
  });

  it('finds an unfinished match, resumes it, and notices when it ends elsewhere', async () => {
    const match = server.createMatch(0);
    await enterMenu();
    const info = { matchId: match.id, kind: 'ranked', opponentName: 'Ben' };
    expect(store().openMatch).toEqual(info);
    await store().resume();
    expectPlaying();
    leaveMenu();
    game().backToMenu();
    expect(store().openMatch).toEqual(info);
    await enterMenu();
    expect(store().openMatch).toEqual(info);
    match.result = 'b_won';
    const { playerLoads } = server;
    await pass(LOBBY_READ_MS);
    expect(store().openMatch).toBeNull();
    expect(server.playerLoads).toBe(playerLoads + 1);
  });

  it('gives up a match that is not on the screen', async () => {
    const match = server.createMatch(0);
    await enterMenu();
    const { playerLoads } = server;
    await store().giveUp();
    expect(match.result).toBe('b_won');
    expect(store().openMatch).toBeNull();
    expect(server.playerLoads).toBe(playerLoads + 1);
  });

  it('a match of another version cannot be opened, but stays in the menu', async () => {
    const match = server.createMatch(0);
    match.engineVersion = 1;
    await enterMenu();
    await store().resume();
    expect(store()).toMatchObject({ phase: 'idle', error: 'engine_mismatch' });
    expect(store().openMatch?.matchId).toBe(match.id);
    expect(game().screen).toBe('menu');
  });

  it('opening gives up after several failures', async () => {
    server.createMatch(0);
    await enterMenu();
    server.down = true;
    const opening = store().resume();
    expect(store().phase).toBe('opening');
    await pass(5000);
    await opening;
    expect(store()).toMatchObject({ phase: 'idle', error: 'unavailable' });
    expect(store().openMatch).not.toBeNull();
  });
});

describe('match on the screen', () => {
  async function start(me: 0 | 1 = 0): Promise<void> {
    server.createMatch(me);
    server.queue = [{ state: 'matched', matchId: server.match?.id ?? '' }];
    await store().search();
    await pass(1);
    expectPlaying();
  }

  it('is played to its end, reported once, and left for the next search', async () => {
    await start(1);
    const { playerLoads } = server;
    await playOut();
    await pass(1);
    expect(game().snapshot?.phase).toBe('finished');
    expect(game().report).toMatchObject({ state: 'done', result: { repeated: true } });
    expect(server.count('report_match')).toBe(1);
    expect(server.playerLoads).toBe(playerLoads + 1);
    expect(store()).toMatchObject({ phase: 'playing', clock: null });

    // "New opponent" on the result screen.
    server.queue = [{ state: 'waiting', waitedMs: 0 }];
    game().backToMenu();
    expect(store()).toMatchObject({ phase: 'idle', kind: null, openMatch: null });
    void store().search();
    expect(store().phase).toBe('searching');
    expect(game().screen).toBe('menu');
  });

  it('"play again" of the game store goes back to the menu', async () => {
    await start();
    await store().giveUp();
    await pass(1);
    await game().startMatch();
    expect(game()).toMatchObject({ screen: 'menu', session: null });
    expect(store().phase).toBe('idle');
    expect(server.count('create_match')).toBe(0);
  });

  it('leaving keeps the match open and ends every timer and subscription', async () => {
    await start();
    const id = server.match?.id;
    game().backToMenu();
    expect(store()).toMatchObject({ phase: 'idle', kind: null, clock: null });
    expect(store().openMatch?.matchId).toBe(id);
    expect(server.matchWatchers.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(server.match?.result).toBe('pending');
  });

  it('giving up shows the result with its report', async () => {
    await start();
    await store().giveUp();
    await pass(1);
    expect(game().snapshot).toMatchObject({ phase: 'finished', winner: 1 });
    expect(game().report).toMatchObject({ state: 'done', result: { outcome: 'loss' } });
    expect(store().phase).toBe('playing');
  });

  it('giving up without a connection is an error, the match goes on', async () => {
    await start();
    server.down = true;
    await store().giveUp();
    expect(store()).toMatchObject({ phase: 'playing', error: 'unavailable' });
    expect(game().snapshot?.phase).toBe('draft');
  });

  it('the opponent gives up: finished and reported', async () => {
    await start(0);
    server.finish('a_won');
    await pass(1);
    expect(game().snapshot).toMatchObject({ phase: 'finished', winner: 0 });
    expect(game().report.state).toBe('done');
  });

  it('a failed report can be repeated', async () => {
    await start(0);
    server.errors.report_match = 'internal';
    server.finish('a_won');
    await pass(1);
    expect(game().report.state).toBe('failed');
    server.errors = {};
    await game().retryReport();
    expect(game().report.state).toBe('done');
  });

  it('left before the last battle was shown: the profile is read again', async () => {
    await start(0);
    const { playerLoads } = server;
    for (let i = 0; i < 20_000 && server.match?.result === 'pending'; i++) {
      if (game().session?.getSnapshot().offer != null) game().play(0);
      if (performance.now() >= (server.match?.draftAt ?? 0)) server.opponentPicks();
      game().session?.advance(200);
      await pass(200);
    }
    expect(game().snapshot?.phase).not.toBe('finished');
    game().backToMenu();
    await pass(1);
    expect(store().openMatch).toBeNull();
    expect(server.playerLoads).toBe(playerLoads + 1);
  });

  it('going back from the choice of a name to the sign-in keeps the invitation link', async () => {
    await start();
    const { player } = useAccountStore.getState();
    useAccountStore.setState({
      status: 'onboarding',
      player: player === null ? null : { ...player, username: null },
    });
    store().setJoinCode('ABCDEFGH');
    await useAccountStore.getState().signOut();
    expect(store().joinCode).toBe('ABCDEFGH');
  });

  it('signing out ends everything', async () => {
    await start();
    store().setJoinCode('ABCDEFGH');
    store().reset();
    await useAccountStore.getState().signOut();
    await pass(1);
    expect(store()).toMatchObject({
      available: true,
      phase: 'idle',
      openMatch: null,
      challenges: [],
      joinCode: null,
    });
    expect(game()).toMatchObject({ screen: 'menu', session: null });
    expect(server.matchWatchers.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('without a server everything online is off', async () => {
  setBackendForTests({ ...server.backend(), online: null });
  store().reset();
  expect(store().available).toBe(false);
  await store().search();
  await store().createLink();
  await store().accept('ABCDEFGH');
  expect(store().phase).toBe('idle');
  expect(server.calls).toEqual([]);
  store().watchLobby()();
});
