/**
 * The one AudioContext of the app and its output chain:
 *
 *   sfx bus  \
 *             +-> mix -> compressor -> soft clipper -> speakers
 *   music bus/
 *
 * The context is created only after the first touch (iOS and Chrome refuse to start audio
 * before that), pauses while the page is hidden, and nothing here throws if Web Audio is
 * missing: `ready` is then simply false and every sound is skipped.
 */
import type { Synth } from './synth.ts';

export type ContextFactory = () => AudioContext | null;

/** The browser's AudioContext, or null (old browsers, tests, blocked). */
export function browserContextFactory(): AudioContext | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (Ctor === undefined) return null;
  return new Ctor();
}

/** Slider position to gain: a squared curve feels more even to the ear than a linear one. */
export function volumeToGain(volume: number): number {
  const v = Math.min(1, Math.max(0, volume));
  return v * v;
}

/**
 * Gain of the music relative to the effects at the same slider position: the files are mastered
 * loud (about -17 LUFS), and battle sounds have to stay in front.
 */
const MUSIC_TRIM = 0.4;

/** tanh curve: nothing that passes can exceed full scale. */
function softClipCurve(): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) curve[i] = Math.tanh((i / (n - 1)) * 4 - 2) * 0.98;
  return curve;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private failed = false;
  private hidden = false;
  private readonly listeners = new Set<() => void>();
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private synthState: Synth | null = null;
  /** Volumes as gains (0 = off); remembered until the context exists. */
  private sfxLevel = 0;
  private musicLevel = 0;

  private readonly factory: ContextFactory;
  private readonly random: () => number;

  constructor(factory: ContextFactory = browserContextFactory, random: () => number = Math.random) {
    this.factory = factory;
    this.random = random;
  }

  /** Audio is running and may be used right now. */
  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running' && !this.hidden;
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  get sfxOn(): boolean {
    return this.sfxLevel > 0;
  }

  get musicOn(): boolean {
    return this.musicLevel > 0;
  }

  get synth(): Synth | null {
    return this.synthState;
  }

  get musicOut(): AudioNode | null {
    return this.musicGain;
  }

  /** Calls `fn` whenever `ready` may have changed. Returns the unsubscribe function. */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of [...this.listeners]) {
      try {
        fn();
      } catch {
        // A broken listener never stops the others.
      }
    }
  }

  /**
   * Called from touch, click and key handlers: creates the context on the first call and
   * starts it (again) if the browser or the system has paused it.
   */
  unlock(): void {
    try {
      if (this.ctx === null && !this.failed) {
        this.create();
        this.notify();
      }
      const ctx = this.ctx;
      if (ctx === null || this.hidden) return;
      if (ctx.state !== 'running') {
        void ctx.resume().then(
          () => this.notify(),
          () => undefined,
        );
      }
    } catch {
      this.failed = true;
    }
  }

  private create(): void {
    const ctx = this.factory();
    if (ctx === null) {
      this.failed = true;
      return;
    }
    const mix = ctx.createGain();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 10;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;
    const clipper = ctx.createWaveShaper();
    clipper.curve = softClipCurve();
    clipper.oversample = '2x';
    mix.connect(compressor);
    compressor.connect(clipper);
    clipper.connect(ctx.destination);
    const sfx = ctx.createGain();
    const music = ctx.createGain();
    sfx.connect(mix);
    music.connect(mix);
    this.ctx = ctx;
    this.sfxGain = sfx;
    this.musicGain = music;
    this.applyLevels();
    this.synthState = { ctx, out: sfx, noise: makeNoise(ctx), random: this.random };
    ctx.onstatechange = () => this.notify();
  }

  /** `sfx` and `music` are slider volumes (0..1); 0 or `off` mutes. */
  setVolumes(sfx: number, sfxOn: boolean, music: number, musicOn: boolean): void {
    this.sfxLevel = sfxOn ? volumeToGain(sfx) : 0;
    this.musicLevel = musicOn ? volumeToGain(music) * MUSIC_TRIM : 0;
    this.applyLevels();
    this.notify();
  }

  private applyLevels(): void {
    const ctx = this.ctx;
    if (ctx === null || this.sfxGain === null || this.musicGain === null) return;
    const now = ctx.currentTime;
    // A short ramp instead of a jump: no clicks while the slider moves.
    this.sfxGain.gain.setTargetAtTime(this.sfxLevel, now, 0.02);
    this.musicGain.gain.setTargetAtTime(this.musicLevel, now, 0.05);
  }

  /** The page went to the background or came back. */
  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    const ctx = this.ctx;
    try {
      if (ctx !== null) {
        if (hidden) void ctx.suspend().catch(() => undefined);
        else
          void ctx.resume().then(
            () => this.notify(),
            () => undefined,
          );
      }
    } catch {
      // Ignored: sound must never break the app.
    }
    this.notify();
  }
}

/** One second of white noise, shared by all noise sounds. */
function makeNoise(ctx: AudioContext): AudioBuffer {
  const length = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // A fixed generator: the same noise on every device and every run.
  let seed = 22222;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = seed / 0x80000000 - 1;
  }
  return buffer;
}
