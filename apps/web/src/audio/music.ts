/**
 * Plays the music loops. A look-ahead scheduler (a timer that wakes up every 40 ms and
 * schedules everything that is due in the next 0.2 s on the audio clock) keeps the beat
 * exact even when the page is busy drawing. Switching loops cross-fades.
 */
import type { AudioEngine } from './engine.ts';
import { HAT, KICK, SNARE, getTrack, type CompiledTrack, type TrackId } from './musicData.ts';
import { noise, tone } from './synth.ts';

export const LOOKAHEAD_S = 0.2;
export const TIMER_MS = 40;
/** A step that is already this much in the past is skipped instead of played late. */
const STALE_S = 0.06;
export const FADE_S = 1.4;

/**
 * Hands out the steps of a loop, one after the other: step n sounds at `start + n * stepSeconds`.
 * Every step is handed out exactly once, however irregular the calls of `tick` are.
 */
export class StepClock {
  private next = 0;
  skipped = 0;

  readonly start: number;
  readonly stepSeconds: number;

  constructor(start: number, stepSeconds: number) {
    this.start = start;
    this.stepSeconds = stepSeconds;
  }

  /** Index of the next step to be handed out. */
  get nextStep(): number {
    return this.next;
  }

  timeOf(step: number): number {
    return this.start + step * this.stepSeconds;
  }

  /** Calls `onStep(step, time)` for every step due before `now + lookahead`. */
  tick(now: number, lookahead: number, onStep: (step: number, time: number) => void): void {
    const horizon = now + lookahead;
    for (;;) {
      const time = this.start + this.next * this.stepSeconds;
      if (time >= horizon) return;
      const step = this.next++;
      if (time < now - STALE_S) this.skipped++;
      else onStep(step, time);
    }
  }
}

export interface Timers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const browserTimers: Timers = {
  set: (fn, ms) => globalThis.setInterval(fn, ms),
  clear: (handle) => globalThis.clearInterval(handle as ReturnType<typeof setInterval>),
};

interface Playing {
  track: CompiledTrack;
  clock: StepClock;
  gain: GainNode;
  leadBus: BiquadFilterNode;
  /** After a fade-out: the audio time at which the nodes are released. */
  disposeAt: number | null;
}

export class MusicPlayer {
  private wanted: TrackId | null = null;
  private current: Playing | null = null;
  private fading: Playing[] = [];
  private handle: unknown = null;
  /** Steps handed to the synthesizer, for tests. */
  scheduledSteps = 0;

  private readonly engine: AudioEngine;
  private readonly timers: Timers;

  constructor(engine: AudioEngine, timers: Timers = browserTimers) {
    this.engine = engine;
    this.timers = timers;
    engine.onChange(() => this.sync());
  }

  get playingTrack(): TrackId | null {
    return this.current?.track.id ?? null;
  }

  /** Which loop should sound; null = silence. Fades from the loop that sounds now. */
  setTrack(id: TrackId | null): void {
    this.wanted = id;
    this.sync();
  }

  private sync(): void {
    try {
      this.syncUnsafe();
    } catch {
      // Music must never break the app.
    }
  }

  private syncUnsafe(): void {
    const engine = this.engine;
    const ctx = engine.context;
    const active = engine.ready && engine.musicOn && ctx !== null;
    if (!active) {
      // Muted: stop at once. Paused (page hidden): keep the position, the clock stands still.
      if (ctx !== null && !engine.musicOn) this.disposeAll();
      this.stopTimer();
      return;
    }
    const wantedNow = this.wanted;
    if (this.current !== null && this.current.track.id !== wantedNow) this.fadeOutCurrent(ctx);
    if (wantedNow !== null && this.current === null) this.startTrack(wantedNow, ctx);
    if (this.current !== null || this.fading.length > 0) this.startTimer();
    else this.stopTimer();
  }

  private startTrack(id: TrackId, ctx: AudioContext): void {
    const out = this.engine.musicOut;
    if (out === null) return;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + FADE_S);
    gain.connect(out);
    const leadBus = ctx.createBiquadFilter();
    leadBus.type = 'lowpass';
    leadBus.frequency.value = 3200;
    leadBus.connect(gain);
    const track = getTrack(id);
    this.current = {
      track,
      clock: new StepClock(now + 0.08, track.stepSeconds),
      gain,
      leadBus,
      disposeAt: null,
    };
  }

  private fadeOutCurrent(ctx: AudioContext): void {
    const p = this.current;
    if (p === null) return;
    const now = ctx.currentTime;
    p.gain.gain.cancelScheduledValues(now);
    p.gain.gain.setValueAtTime(p.gain.gain.value, now);
    p.gain.gain.linearRampToValueAtTime(0, now + FADE_S);
    p.disposeAt = now + FADE_S + 0.3;
    this.fading.push(p);
    this.current = null;
  }

  private disposeAll(): void {
    if (this.current !== null) release(this.current);
    for (const p of this.fading) release(p);
    this.current = null;
    this.fading = [];
  }

  private startTimer(): void {
    if (this.handle !== null) return;
    this.handle = this.timers.set(() => this.pump(), TIMER_MS);
  }

  private stopTimer(): void {
    if (this.handle === null) return;
    this.timers.clear(this.handle);
    this.handle = null;
  }

  /** One wake-up of the timer: schedules what is due and releases faded-out loops. */
  pump(): void {
    try {
      const engine = this.engine;
      const ctx = engine.context;
      const synth = engine.synth;
      if (ctx === null || synth === null || !engine.ready) return;
      const now = ctx.currentTime;
      const cur = this.current;
      if (cur !== null) {
        cur.clock.tick(now, LOOKAHEAD_S, (step, time) => {
          this.scheduledSteps++;
          playStep(engine, cur, step, time);
        });
      }
      if (this.fading.length > 0) {
        this.fading = this.fading.filter((p) => {
          if (p.disposeAt !== null && now >= p.disposeAt) {
            release(p);
            return false;
          }
          return true;
        });
        if (this.fading.length === 0 && this.current === null) this.stopTimer();
      }
    } catch {
      // A failing note must not stop the others.
    }
  }
}

function release(p: Playing): void {
  try {
    p.leadBus.disconnect();
    p.gain.disconnect();
  } catch {
    // Already released.
  }
}

/** Plays everything that starts on `step` of the loop. */
function playStep(engine: AudioEngine, p: Playing, step: number, time: number): void {
  const s = engine.synth;
  if (s === null) return;
  const t = p.track;
  const i = step % t.loopSteps;
  const sec = t.stepSeconds;

  const lead = t.lead[i] as number;
  if (lead > 0) {
    const f = t.hz[lead] as number;
    tone(s, 'square', time, (t.leadLen[i] as number) * sec * 0.92, f, f, 0.05, 0.01, p.leadBus);
  }
  const bass = t.bass[i] as number;
  if (bass > 0) {
    const f = t.hz[bass] as number;
    tone(s, 'triangle', time, (t.bassLen[i] as number) * sec * 0.9, f, f, 0.2, 0.01, p.gain);
  }
  const arp = t.arp[i] as number;
  if (arp > 0) {
    const f = t.hz[arp] as number;
    tone(s, 'sine', time, sec * 2.6, f, f, 0.07, 0.01, p.gain);
  }
  const d = t.drums[i] as number;
  if (d !== 0) {
    const g = t.drumGain;
    if ((d & KICK) !== 0) tone(s, 'sine', time, 0.15, 150, 45, 0.34 * g, 0.002, p.gain);
    if ((d & SNARE) !== 0) {
      noise(s, 'bandpass', time, 0.12, 1900, 1500, 0.9, 0.12 * g, 0.002, p.gain);
      tone(s, 'triangle', time, 0.08, 220, 130, 0.1 * g, 0.002, p.gain);
    }
    if ((d & HAT) !== 0) noise(s, 'highpass', time, 0.04, 7500, 7500, 0.7, 0.05 * g, 0.002, p.gain);
  }
}
