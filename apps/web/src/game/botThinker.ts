/**
 * Lets the expensive bots (hard, master) think in a Web Worker, so that the picture does not
 * freeze. The decision is the same as `nextBotPick` on the main thread, which also steps in
 * whenever the worker is missing, fails or takes too long.
 *
 * One worker per match: it starts with the match, answers all decisions and ends with `dispose`.
 */
import { getOffer, type BotLevelId, type MatchState } from '@rumble-realms/engine';
import { nextBotPick, type MatchTicket } from '@rumble-realms/shared';
import type { BotAnswer, BotRequest } from './botSolver.ts';
import { BOT_WORKER_TIMEOUT_MS } from './config.ts';

export interface BotThinker {
  /**
   * Whether `slot` has the decision for the pick that is due, without a long calculation or
   * because there is no worker to wait for. The first call for a pick starts the calculation.
   * `waitedMs`: how long the pick has been due.
   */
  ready(match: MatchState, waitedMs: number): boolean;
  slot(match: MatchState): number;
  /** The match has left the screen: stops the worker, even in the middle of a calculation. */
  dispose(): void;
}

/** What is used of a `Worker`. */
export type BotWorkerPort = Pick<
  Worker,
  'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'
>;

/** Levels that simulate battles. The others decide within a millisecond or so. */
const SLOW_LEVELS: readonly BotLevelId[] = ['hard', 'master'];

/** Null where there are no workers (tests, old browsers). */
export function startBotWorker(): BotWorkerPort | null {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('./botWorker.ts', import.meta.url), { type: 'module' });
}

/** Null if the bot is to decide on the main thread: a fast level, or no worker available. */
export function createBotThinker(
  ticket: MatchTicket,
  start: () => BotWorkerPort | null = startBotWorker,
): BotThinker | null {
  if (!SLOW_LEVELS.includes(ticket.botLevel)) return null;
  let worker: BotWorkerPort | null = null;
  try {
    worker = start();
  } catch {
    // Forbidden by the browser or its settings.
  }
  if (worker === null) return null;

  let disposed = false;
  /** The latest request; answers to older ones are dropped. */
  let asked: { id: number; picks: number[]; offers: number; slot: number | null } | null = null;

  /** Without a worker, the rest of the match is decided on the main thread. */
  function stop(): void {
    if (worker === null) return;
    worker.onmessage = null;
    worker.onerror = null;
    worker.onmessageerror = null;
    worker.terminate();
    worker = null;
  }

  worker.onerror = (event) => {
    event.preventDefault();
    stop();
  };
  worker.onmessageerror = stop;
  worker.onmessage = (event: MessageEvent<BotAnswer>) => {
    const { id, slot } = event.data;
    if (asked === null || id !== asked.id) return;
    if (slot !== null && Number.isInteger(slot) && slot >= 0 && slot < asked.offers) {
      asked.slot = slot;
    } else stop();
  };

  function requestFor(match: MatchState): typeof asked {
    if (asked === null || asked.picks.length !== match.picks.length) return null;
    return asked.picks.every((slot, i) => slot === match.picks[i]) ? asked : null;
  }

  function ask(match: MatchState): void {
    const id = (asked?.id ?? 0) + 1;
    asked = { id, picks: [...match.picks], offers: getOffer(match).slots.length, slot: null };
    const request: BotRequest = { id, ticket, picks: asked.picks };
    try {
      worker?.postMessage(request);
    } catch {
      stop();
    }
  }

  return {
    ready(match, waitedMs) {
      // Nobody is waiting any more; above all, do not calculate on the main thread now.
      if (disposed) return false;
      if (worker !== null && requestFor(match) === null) ask(match);
      if (typeof requestFor(match)?.slot === 'number') return true;
      if (waitedMs >= BOT_WORKER_TIMEOUT_MS) stop();
      return worker === null;
    },
    slot: (match) => requestFor(match)?.slot ?? nextBotPick(match, ticket),
    dispose() {
      disposed = true;
      stop();
    },
  };
}
