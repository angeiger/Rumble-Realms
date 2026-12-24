/**
 * Timing of the pack opening (SPEC 7.4): closed -> shaking -> bursting -> reward.
 *
 * The chest shakes while the server answers (at least SHAKE_MIN_MS), then the lid bursts open and the reward
 * flies out and lands, then name and amount appear. A tap skips straight to the end; sounds play at most once each.
 * Pure logic with timers only, so it can be tested without a DOM.
 */
export type PackPhase = 'closed' | 'shaking' | 'bursting' | 'reward';
export type PackCue = 'packShake' | 'packOpen' | 'packReward';

/** The chest shakes at least this long, even if the answer is already there. */
export const SHAKE_MIN_MS = 700;
/** Burst start until the reward has landed (the "reward" cue and the count-up start here). */
export const LAND_MS = 600;
/** Burst start until the final state (name, amount and button visible). Total stays under 2 s. */
export const BURST_MS = 1100;

export interface PackSequenceOptions {
  /** Called whenever the phase changes (also for `reset`). */
  onPhase: (phase: PackPhase) => void;
  /** Called when a sound should play; each cue at most once per pack. */
  onCue: (cue: PackCue) => void;
  /** With reduced motion there is no shaking and no burst: the reward just appears. */
  reducedMotion?: boolean;
  initialPhase?: 'closed' | 'reward';
}

export interface PackSequence {
  readonly phase: PackPhase;
  /** The player asked to open: starts shaking. Ignored unless the phase is `closed`. */
  start: () => void;
  /** The server answered with a reward. */
  resolve: () => void;
  /** The server answered with an error: the chest calms down. */
  fail: () => void;
  /** Tap during the animation: jump to the end as soon as the reward is known. */
  skip: () => void;
  /** Back to `closed` for the next pack. */
  reset: () => void;
  /** Stop all timers; the sequence does nothing afterwards. */
  dispose: () => void;
}

export function createPackSequence(opts: PackSequenceOptions): PackSequence {
  let phase: PackPhase = opts.initialPhase ?? 'closed';
  let resolved = false;
  let shakeDone = false;
  let skipped = false;
  let disposed = false;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const played = new Set<PackCue>();

  const clearTimers = (): void => {
    for (const id of timers) clearTimeout(id);
    timers = [];
  };
  const later = (ms: number, fn: () => void): void => {
    timers.push(
      setTimeout(() => {
        if (!disposed) fn();
      }, ms),
    );
  };
  const cue = (c: PackCue): void => {
    if (played.has(c)) return;
    played.add(c);
    opts.onCue(c);
  };
  const setPhase = (next: PackPhase): void => {
    if (phase === next) return;
    phase = next;
    opts.onPhase(next);
  };
  const toReward = (): void => {
    clearTimers();
    setPhase('reward');
    cue('packReward');
  };
  const burst = (): void => {
    setPhase('bursting');
    cue('packOpen');
    later(LAND_MS, () => cue('packReward'));
    later(BURST_MS, toReward);
  };
  const advance = (): void => {
    if (phase !== 'shaking' || !resolved) return;
    if (skipped || opts.reducedMotion === true) toReward();
    else if (shakeDone) burst();
  };
  const forget = (): void => {
    clearTimers();
    resolved = false;
    shakeDone = false;
    skipped = false;
    played.clear();
  };

  return {
    get phase() {
      return phase;
    },
    start() {
      if (disposed || phase !== 'closed') return;
      forget();
      setPhase('shaking');
      if (opts.reducedMotion === true) {
        shakeDone = true;
        return;
      }
      cue('packShake');
      later(SHAKE_MIN_MS, () => {
        shakeDone = true;
        advance();
      });
    },
    resolve() {
      if (disposed) return;
      resolved = true;
      advance();
    },
    fail() {
      if (disposed) return;
      forget();
      setPhase('closed');
    },
    skip() {
      if (disposed) return;
      skipped = true;
      if (phase === 'bursting') toReward();
      else advance();
    },
    reset() {
      if (disposed) return;
      forget();
      setPhase('closed');
    },
    dispose() {
      disposed = true;
      clearTimers();
    },
  };
}
