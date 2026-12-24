import { hashState } from '@rumble-realms/engine';
import { MATCH_START_MS, PICK_GRACE_MS, PICK_TIME_MS } from '@rumble-realms/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setBackendForTests } from '../backend/index.ts';
import type { OnlineBackend } from '../backend/types.ts';
import { FakeServer, type FakeMatch } from './fakeOnline.ts';
import { startOnlineMatch, type MatchStatus, type OnlineMatch } from './onlineMatch.ts';

let server: FakeServer;
let online: OnlineBackend;
let app: OnlineMatch;
let statuses: MatchStatus[];
let onOver: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
  const backend = server.backend();
  online = backend.online as OnlineBackend;
  setBackendForTests(backend);
  statuses = [];
  onOver = vi.fn<() => void>();
});

afterEach(() => {
  app.stop();
  // Whatever a test did: nothing keeps running after leaving.
  expect(vi.getTimerCount()).toBe(0);
  expect(server.matchWatchers.size).toBe(0);
  setBackendForTests(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(match: FakeMatch): OnlineMatch {
  app = startOnlineMatch({
    online,
    view: server.view(match),
    onStatus: (s) => statuses.push(s),
    onOver,
  });
  return app;
}

/** The match in which the app has the first (or the second) pick. */
function create(first: boolean): FakeMatch {
  const match = server.createMatch(0);
  if ((server.due() === 0) !== first) match.me = 1;
  return match;
}

/** Time passes, on the screen as well. `each` runs before every frame. */
async function run(ms: number, each: () => void = () => undefined, frame = 100): Promise<void> {
  for (let t = 0; t < ms; t += frame) {
    each();
    app.session.advance(frame);
    await vi.advanceTimersByTimeAsync(frame);
  }
}

const phase = (): string => app.session.getSnapshot().phase;
const mayPick = (): boolean => app.session.getSnapshot().offer !== null;

/** Both sides pick as soon as they can. */
function bothPlay(): void {
  if (mayPick()) app.session.play(0);
  const m = server.match as FakeMatch;
  if (performance.now() >= m.draftAt) server.opponentPicks();
}

async function playOut(each: () => void = bothPlay): Promise<void> {
  for (let i = 0; i < 900 && phase() !== 'finished'; i++) await run(1000, each);
  expect(phase()).toBe('finished');
}

function expectSameAsServer(match: FakeMatch): void {
  expect(app.session.picks).toEqual(match.picks);
  const truth = server.replay(match);
  expect(truth.phase).toBe('finished');
  expect(app.session.getSnapshot().winner).toBe(truth.winner);
  expect(hashState(app.session.battle)).toBe(hashState(truth.battle));
}

describe('online match', () => {
  for (const me of [0, 1] as const) {
    it(`plays a whole match as player ${me} and ends like the server`, async () => {
      const match = server.createMatch(me);
      open(match);
      await playOut();
      expectSameAsServer(match);
      expect(app.over).toBe(true);
      expect(onOver).toHaveBeenCalledTimes(1);
      expect(match.missed).toEqual([0, 0]);
      expect(server.calls.every((c) => c === 'match_pick')).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });
  }

  it('plays the same match without any Realtime message', async () => {
    server.deaf = true;
    const match = server.createMatch(0);
    open(match);
    await playOut();
    expectSameAsServer(match);
  });

  it('survives late, repeated and lost messages', async () => {
    const match = server.createMatch(1);
    open(match);
    const old: ReturnType<FakeServer['state']>[] = [];
    let n = 0;
    await playOut(() => {
      n++;
      server.deaf = n % 3 === 0;
      bothPlay();
      old.push(server.state(match));
      if (n % 7 === 0) {
        const late = old[Math.max(0, old.length - 40)];
        for (const w of [...server.matchWatchers]) {
          if (late) w.onState(late);
          w.onState(server.state(match));
        }
      }
    });
    expectSameAsServer(match);
  });

  it('repeats a pick until the server has answered; it counts once', async () => {
    const match = create(true);
    open(match);
    server.deaf = true;
    server.loseAnswers = true;
    app.session.play(1);
    await run(1000);
    expect(match.picks).toEqual([1]);
    expect(server.count('match_pick')).toBeGreaterThan(1);
    server.loseAnswers = false;
    await run(5000);
    const sent = server.count('match_pick');
    expect(match.picks).toEqual([1]);
    await run(5000);
    expect(server.count('match_pick')).toBe(sent);
  });

  it('a lost connection is shown; the pick goes out when it is back', async () => {
    const match = create(true);
    open(match);
    await run(200);
    expect(app.status.connected).toBe(true);
    server.setChannel(false);
    expect(app.status.connected).toBe(false);
    server.down = true;
    app.session.play(2);
    await run(8000);
    expect(match.picks).toEqual([]);
    expect(app.session.picks).toEqual([2]);
    server.down = false;
    server.setChannel(true);
    await run(5000);
    expect(match.picks).toEqual([2]);
    expect(app.status.connected).toBe(true);
  });

  it('the clock shows at most the pick time and only the pick that is due', async () => {
    const match = create(true);
    open(match);
    expect(app.status.clock).toBeNull(); // extra time to load
    await run(MATCH_START_MS + 200);
    expect(app.status.clock).toEqual({
      mine: true,
      endsAt: match.deadlineAt - PICK_GRACE_MS,
    });
    app.session.play(0);
    await run(200);
    expect(app.status.clock?.mine).toBe(false);
    let clocks = 0;
    await playOut(() => {
      if (Math.floor(performance.now() / 100) % 10 === 0) bothPlay(); // think a little
      const { clock } = app.status;
      if (clock === null) return;
      clocks++;
      expect(phase()).toBe('draft');
      expect(clock.endsAt - performance.now()).toBeLessThanOrEqual(PICK_TIME_MS);
      expect(clock.mine).toBe(mayPick());
    });
    expect(clocks).toBeGreaterThan(0);
    expect(app.status.clock).toBeNull();
  });

  it('claims expired turns: a random pick first, then the match is lost', async () => {
    const match = create(true);
    open(match);
    await run(MATCH_START_MS + PICK_TIME_MS + PICK_GRACE_MS - 200);
    expect(server.count('match_timeout')).toBe(0);
    await run(1500);
    expect(match.picks).toEqual([2]);
    expect(app.session.picks).toEqual([2]);
    expect(app.status.missed).toEqual({ mine: 1, theirs: 0 });
    server.opponentPicks();
    await run(PICK_TIME_MS + PICK_GRACE_MS + 1500);
    expect(match.result).toBe(match.me === 0 ? 'b_won' : 'a_won');
    expect(app.session.getSnapshot()).toMatchObject({
      phase: 'finished',
      winner: match.me === 0 ? 1 : 0,
    });
    expect(onOver).toHaveBeenCalledTimes(1);
    // The missed picks reached the limit: the reason is known for sure.
    expect(app.status.ending).toEqual({ reason: 'missed', who: 'me' });
  });

  it('claims the turn of an opponent who is away, again after too_early', async () => {
    const match = create(false);
    open(match);
    server.errors.match_timeout = 'too_early';
    await run(MATCH_START_MS + PICK_TIME_MS + PICK_GRACE_MS + 3000);
    const early = server.count('match_timeout');
    expect(early).toBeGreaterThan(1);
    expect(early).toBeLessThan(5);
    server.errors = {};
    await run(5000);
    expect(match.picks).toEqual([2]);
    expect(app.status.missed).toEqual({ mine: 0, theirs: 1 });
  });

  it('a refused pick because of too many calls is sent again', async () => {
    const match = create(true);
    open(match);
    await run(200);
    server.errors.match_pick = 'rate_limited';
    app.session.play(0);
    await run(1000);
    expect(match.picks).toEqual([]);
    expect(app.session.picks).toEqual([0]);
    server.errors = {};
    await run(5000);
    expect(match.picks[0]).toBe(0);
  });

  it("gives way when the server has picked before the player's pick arrived", async () => {
    const match = create(true);
    open(match);
    await run(200);
    server.deaf = true;
    server.append(2, true); // the other app has claimed the turn
    app.session.play(0);
    expect(app.session.picks).toEqual([0]);
    await run(300);
    expect(match.picks).toEqual([2]);
    expect(app.session.picks).toEqual([2]);
  });

  it('reads again after not_your_turn and then sends the pick', async () => {
    const match = create(true);
    open(match);
    server.errors.match_pick = 'not_your_turn';
    app.session.play(1);
    const { reads } = server;
    await run(200);
    expect(server.reads).toBeGreaterThan(reads);
    expect(match.picks).toEqual([]);
    server.errors = {};
    await run(3000);
    expect(match.picks).toEqual([1]);
  });

  it('does not repeat a slot the server refuses; the time limit resolves it', async () => {
    const match = create(true);
    open(match);
    server.errors.match_pick = 'bad_slot';
    app.session.play(1);
    await run(10_000);
    expect(server.count('match_pick')).toBe(1);
    await run(PICK_TIME_MS + PICK_GRACE_MS);
    expect(match.picks).toEqual([2]);
    expect(app.session.picks).toEqual([2]);
  });

  it('forfeit ends the match at once', async () => {
    const match = create(true);
    open(match);
    await run(500);
    expect((await app.forfeit()).ok).toBe(true);
    expect(app.session.getSnapshot()).toMatchObject({
      phase: 'finished',
      winner: match.me === 0 ? 1 : 0,
    });
    expect(app.over).toBe(true);
    expect(app.status.ending).toEqual({ reason: 'gaveUp', who: 'me' });
  });

  it('no ending is shown while the match runs', async () => {
    open(create(true));
    await run(500);
    expect(app.status.ending).toBeNull();
  });

  it('forfeit while the last battle is shown goes to the result', async () => {
    const match = server.createMatch(0);
    open(match);
    for (let i = 0; i < 900 && !app.over; i++) await run(1000, bothPlay);
    expect(phase()).not.toBe('finished');
    await app.forfeit();
    expect(phase()).toBe('finished');
    expectSameAsServer(match);
  });

  it('continues after a break at the place where the match is now', async () => {
    const match = server.createMatch(0);
    open(match);
    await run(30_000, bothPlay);
    app.stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(server.matchWatchers.size).toBe(0);
    await vi.advanceTimersByTimeAsync(3000);
    open(match);
    expect(app.session.picks.length).toBeLessThanOrEqual(match.picks.length);
    await playOut();
    expectSameAsServer(match);
  });

  it('reads at once and catches up when the app comes back from the background', async () => {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('document', doc);
    const match = server.createMatch(0);
    open(match);
    for (let i = 0; i < 100 && phase() !== 'battle'; i++) await run(500, bothPlay);
    expect(phase()).toBe('battle');
    doc.visibilityState = 'hidden';
    server.deaf = true;
    const { reads } = server;
    // Nothing is drawn; the battle on the screen stands still.
    await vi.advanceTimersByTimeAsync(match.draftAt - performance.now() + 5000);
    expect(server.reads).toBe(reads);
    expect(phase()).toBe('battle');
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1);
    expect(server.reads).toBe(reads + 1);
    expect(phase()).toBe('draft');
    expect(app.session.getSnapshot().round).toBe(2);
  });

  it('opens a match that is over already without any network', () => {
    const match = server.createMatch(1);
    match.result = 'a_won';
    open(match);
    expect(app.over).toBe(true);
    expect(app.session.getSnapshot()).toMatchObject({ phase: 'finished', winner: 0 });
    // Ended before it was played out and the app does not know why: careful wording.
    expect(app.status.ending).toEqual({ reason: 'early', who: 'me' });
    expect(vi.getTimerCount()).toBe(0);
  });
});
