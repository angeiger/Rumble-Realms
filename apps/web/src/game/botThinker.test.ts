import { BOT_PROFILES, ENGINE_VERSION, type BotLevelId } from '@rumble-realms/engine';
import { nextBotPick, verifyBotMatch, type MatchTicket } from '@rumble-realms/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBotSolver, type BotAnswer, type BotRequest } from './botSolver.ts';
import {
  createBotThinker,
  startBotWorker,
  type BotThinker,
  type BotWorkerPort,
} from './botThinker.ts';
import { BOT_THINK_MS, BOT_WORKER_TIMEOUT_MS, START_DECK } from './config.ts';
import { createLocalSessionHandle, type LocalSessionHandle } from './session.ts';

const FRAME_MS = 50;

/** A worker whose answers the test delivers itself. */
class FakeWorker implements BotWorkerPort {
  onmessage: BotWorkerPort['onmessage'] = null;
  onerror: BotWorkerPort['onerror'] = null;
  onmessageerror: BotWorkerPort['onmessageerror'] = null;
  readonly requests: BotRequest[] = [];
  terminated = 0;
  private readonly solve = createBotSolver();

  postMessage(message: unknown): void {
    this.requests.push(structuredClone(message) as BotRequest);
  }
  terminate(): void {
    this.terminated++;
  }
  get last(): BotRequest {
    return this.requests[this.requests.length - 1] as BotRequest;
  }
  deliver(answer: BotAnswer): void {
    const port = this as unknown as Worker;
    this.onmessage?.call(port, { data: answer } as MessageEvent);
  }
  /** Calculates and delivers the answer to `request`. */
  answer(request: BotRequest = this.last): void {
    this.deliver(this.solve(request));
  }
  fail(): void {
    const event = { preventDefault: () => undefined } as ErrorEvent;
    this.onerror?.call(this as unknown as Worker, event);
  }
}

function ticketOf(level: BotLevelId, seed = 1): MatchTicket {
  return {
    matchId: `${level}-${seed}`,
    seed,
    engineVersion: ENGINE_VERSION,
    botLevel: level,
    botProfile: BOT_PROFILES.find((p) => p.level === level)?.id ?? '',
    player: { deck: [...START_DECK], levels: {}, upgrades: {} },
  };
}

interface Setup extends LocalSessionHandle {
  ticket: MatchTicket;
  worker: FakeWorker;
  thinker: BotThinker;
  slot: ReturnType<typeof vi.fn>;
}

/** A hard match at the moment when the bot's pick becomes due. */
function setup(seed = 1): Setup {
  const ticket = ticketOf('hard', seed);
  const worker = new FakeWorker();
  const thinker = createBotThinker(ticket, () => worker);
  if (thinker === null) throw new Error('no thinker');
  const slot = vi.fn(thinker.slot);
  const h = createLocalSessionHandle({ ticket, playerName: '', thinker: { ...thinker, slot } });
  while (h.session.getSnapshot().turn === 0) h.session.play(0);
  return { session: h.session, match: h.match, ticket, worker, thinker, slot };
}

function advance(s: Setup, ms: number): void {
  for (let t = 0; t < ms; t += FRAME_MS) s.session.advance(FRAME_MS);
}

afterEach(() => vi.unstubAllGlobals());

describe('createBotThinker: when there is one', () => {
  it('only for the levels that simulate battles', () => {
    const start = vi.fn(() => new FakeWorker());
    expect(createBotThinker(ticketOf('easy'), start)).toBeNull();
    expect(createBotThinker(ticketOf('medium'), start)).toBeNull();
    expect(start).not.toHaveBeenCalled();
    expect(createBotThinker(ticketOf('hard'), start)).not.toBeNull();
    expect(createBotThinker(ticketOf('master'), start)).not.toBeNull();
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('none without workers, or if the browser refuses to start one', () => {
    vi.stubGlobal('Worker', undefined);
    expect(startBotWorker()).toBeNull();
    expect(createBotThinker(ticketOf('hard'))).toBeNull();
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('SecurityError');
        }
      },
    );
    expect(createBotThinker(ticketOf('hard'))).toBeNull();
  });
});

describe('a bot match with a worker', () => {
  it('calculates during the thinking time and picks when it is over', () => {
    const s = setup();
    const expected = nextBotPick(s.match, s.ticket);
    const n = s.match.picks.length;
    s.session.advance(FRAME_MS);
    expect(s.worker.requests).toHaveLength(1);
    expect(s.worker.last.picks).toEqual(s.match.picks);
    s.worker.answer();
    advance(s, BOT_THINK_MS - 2 * FRAME_MS);
    expect(s.match.picks).toHaveLength(n);
    s.session.advance(FRAME_MS);
    expect(s.match.picks).toHaveLength(n + 1);
    expect(s.match.picks[n]).toBe(expected);
    expect(s.worker.requests).toHaveLength(1);
  });

  it('waits for a late answer without any change on the screen', () => {
    const s = setup();
    const n = s.match.picks.length;
    const before = s.session.getSnapshot();
    const listener = vi.fn();
    s.session.subscribe(listener);
    advance(s, BOT_THINK_MS * 3);
    expect(s.session.getSnapshot()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    expect(s.worker.requests).toHaveLength(1);
    s.worker.answer();
    s.session.advance(FRAME_MS);
    expect(s.match.picks).toHaveLength(n + 1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('plays a whole match with one worker, and the server accepts every decision', () => {
    const s = setup(4);
    for (let i = 0; i < 100_000 && s.session.getSnapshot().phase !== 'finished'; i++) {
      const asked = s.worker.requests.length;
      if (s.session.getSnapshot().turn === 0) s.session.play(i % 3);
      else s.session.advance(250);
      if (s.worker.requests.length > asked) s.worker.answer();
    }
    const result = verifyBotMatch(s.ticket, s.session.picks);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.botPicksChecked).toBe(result.botPicks);
    expect(s.worker.requests).toHaveLength(result.botPicks);
    expect(s.worker.terminated).toBe(0);
  }, 60_000);
});

describe('fallback to the main thread', () => {
  /** The pick after the failure is right, and the rest of the match does without a worker. */
  function expectFallback(s: Setup, expected: number, n: number): void {
    expect(s.match.picks).toHaveLength(n + 1);
    expect(s.match.picks[n]).toBe(expected);
    expect(s.worker.terminated).toBe(1);
    const asked = s.worker.requests.length;
    while (s.session.getSnapshot().turn === 0) s.session.play(0);
    const next = nextBotPick(s.match, s.ticket);
    advance(s, BOT_THINK_MS);
    expect(s.match.picks[s.match.picks.length - 1]).toBe(next);
    expect(s.worker.requests).toHaveLength(asked);
  }

  it('when the worker does not start or breaks', () => {
    const s = setup();
    const expected = nextBotPick(s.match, s.ticket);
    const n = s.match.picks.length;
    s.session.advance(FRAME_MS);
    s.worker.fail();
    advance(s, BOT_THINK_MS - 2 * FRAME_MS);
    expect(s.match.picks).toHaveLength(n); // still with the usual thinking time
    s.session.advance(FRAME_MS);
    expectFallback(s, expected, n);
  });

  it('when it was already broken before the first pick', () => {
    const s = setup();
    const expected = nextBotPick(s.match, s.ticket);
    const n = s.match.picks.length;
    s.worker.fail();
    advance(s, BOT_THINK_MS);
    expect(s.worker.requests).toHaveLength(0);
    expectFallback(s, expected, n);
  });

  it('when there is no answer for too long', () => {
    const s = setup();
    const expected = nextBotPick(s.match, s.ticket);
    const n = s.match.picks.length;
    advance(s, BOT_WORKER_TIMEOUT_MS - FRAME_MS);
    expect(s.match.picks).toHaveLength(n);
    expect(s.worker.terminated).toBe(0);
    s.session.advance(FRAME_MS);
    expectFallback(s, expected, n);
  });

  it.each([null, -1, 3, 1.5])('when the answer is unusable (%s)', (slot) => {
    const s = setup();
    const expected = nextBotPick(s.match, s.ticket);
    const n = s.match.picks.length;
    s.session.advance(FRAME_MS);
    s.worker.deliver({ id: s.worker.last.id, slot });
    advance(s, BOT_THINK_MS - FRAME_MS);
    expectFallback(s, expected, n);
  });

  it('when the request cannot be sent', () => {
    const s = setup();
    const expected = nextBotPick(s.match, s.ticket);
    const n = s.match.picks.length;
    const send = vi.spyOn(s.worker, 'postMessage').mockImplementation(() => {
      throw new Error('DataCloneError');
    });
    advance(s, BOT_THINK_MS);
    expect(send).toHaveBeenCalledTimes(1);
    expectFallback(s, expected, n);
  });
});

describe('outdated answers', () => {
  it('an answer to another request is dropped', () => {
    const s = setup();
    const n = s.match.picks.length;
    s.session.advance(FRAME_MS);
    const { id } = s.worker.last;
    s.worker.deliver({ id: id - 1, slot: 0 });
    s.worker.deliver({ id: id + 1, slot: 0 });
    advance(s, BOT_THINK_MS * 2);
    expect(s.match.picks).toHaveLength(n);
    expect(s.worker.terminated).toBe(0);
  });

  it('another state of the match is asked for anew, the first answer does not count', () => {
    const s = setup();
    expect(s.thinker.ready(s.match, 0)).toBe(false);
    const first = s.worker.last;
    // The same match, one bot pick later.
    const later = createLocalSessionHandle({
      ticket: s.ticket,
      playerName: '',
      picks: [...s.match.picks, 0],
    });
    while (later.session.getSnapshot().turn === 0) later.session.play(0);
    expect(later.session.getSnapshot().turn).toBe(1);
    expect(s.thinker.ready(later.match, 0)).toBe(false);
    expect(s.worker.requests).toHaveLength(2);
    s.worker.answer(first);
    expect(s.thinker.ready(later.match, 0)).toBe(false);
    s.worker.answer();
    expect(s.thinker.ready(later.match, 0)).toBe(true);
    expect(s.thinker.slot(later.match)).toBe(nextBotPick(later.match, s.ticket));
  });

  it('after leaving, the worker is gone and nothing is calculated or played any more', () => {
    const s = setup();
    const n = s.match.picks.length;
    s.session.advance(FRAME_MS);
    const { onmessage } = s.worker;
    s.thinker.dispose();
    expect(s.worker.terminated).toBe(1);
    expect(s.worker.onmessage).toBeNull();
    // An answer that was already on its way, and frames that still come.
    onmessage?.call(
      s.worker as unknown as Worker,
      {
        data: { id: s.worker.last.id, slot: 0 },
      } as MessageEvent,
    );
    advance(s, BOT_WORKER_TIMEOUT_MS * 2);
    expect(s.match.picks).toHaveLength(n);
    expect(s.slot).not.toHaveBeenCalled();
    s.thinker.dispose();
    expect(s.worker.terminated).toBe(1);
  });
});
