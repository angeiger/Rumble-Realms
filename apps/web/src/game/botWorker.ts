/** Web Worker around `createBotSolver`: one answer per request, in order. */
import { createBotSolver, type BotAnswer, type BotRequest } from './botSolver.ts';

/** The part of the worker's global scope used here (the project has the types of a page). */
interface WorkerScope {
  onmessage: ((event: MessageEvent<BotRequest>) => void) | null;
  postMessage(answer: BotAnswer): void;
}

const scope = globalThis as unknown as WorkerScope;
const solve = createBotSolver();

scope.onmessage = (event) => scope.postMessage(solve(event.data));
