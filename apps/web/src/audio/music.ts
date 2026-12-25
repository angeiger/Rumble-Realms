/**
 * Plays the music files: one loop at a time, cross-faded, an extra layer on top of the battle loop
 * and the jingles at the end of a match.
 *
 * The loops are AudioBuffers with loop points, so they repeat without a gap, and they stand still
 * together with the AudioContext while the page is hidden. A decoded loop takes about 35 MB, so only
 * what is needed now is kept. Whatever cannot be loaded is simply not heard.
 */
import type { AudioEngine } from './engine.ts';
import {
  MUSIC_FILES,
  loadMusicFile,
  type JingleId,
  type MusicId,
  type TrackId,
} from './musicFiles.ts';

/** From one loop to the next. */
export const FADE_S = 2;
/** Into silence, at the end of a match: the jingle follows. */
export const FADE_OUT_S = 0.5;
/** The extra layer comes and goes slowly. */
export const LAYER_FADE_S = 3;
/** Loudness of the jingles between the effects. */
const JINGLE_GAIN = 0.55;

export type MusicLoader = (id: MusicId) => Promise<ArrayBuffer | null>;

interface Playing {
  id: MusicId;
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** Audio time at which the loop was at its beginning. */
  origin: number;
}

/** Older versions of Safari only know the form with callbacks. */
function decode(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const promise = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
    promise?.then(resolve, reject);
  });
}

export class MusicPlayer {
  private wanted: TrackId | null = null;
  private wantFinal = false;
  private wantJingles = false;
  private track: Playing | null = null;
  private layer: Playing | null = null;
  private readonly buffers = new Map<MusicId, AudioBuffer>();
  private readonly loading = new Set<MusicId>();
  /** Could not be loaded; tried again when the music changes the next time. */
  private readonly failed = new Set<MusicId>();

  private readonly engine: AudioEngine;
  private readonly load: MusicLoader;

  constructor(engine: AudioEngine, load: MusicLoader = loadMusicFile) {
    this.engine = engine;
    this.load = load;
    engine.onChange(() => this.sync());
  }

  /** The loop that sounds now (not one that is fading out or still loading). */
  get playingTrack(): TrackId | null {
    return (this.track?.id as TrackId | undefined) ?? null;
  }

  get finalLayerOn(): boolean {
    return this.layer !== null;
  }

  /** What is decoded and in memory. */
  get loaded(): MusicId[] {
    return [...this.buffers.keys()];
  }

  /** Which loop should sound; null = silence. The old loop goes on until the new one is ready. */
  setTrack(id: TrackId | null): void {
    this.wanted = id;
    this.failed.clear();
    this.sync();
  }

  /** The extra layer of the battle loop: somebody has only one life left. */
  setFinal(on: boolean): void {
    if (on === this.wantFinal) return;
    this.wantFinal = on;
    this.sync();
  }

  /** Keeps the jingles ready, because they have to come at the right moment. */
  setJinglesReady(on: boolean): void {
    if (on === this.wantJingles) return;
    this.wantJingles = on;
    this.sync();
  }

  /** Plays a jingle as an effect. False if it is not there; then something else should sound. */
  playJingle(id: JingleId, delay = 0): boolean {
    try {
      const { context: ctx, synth, ready, sfxOn } = this.engine;
      const buffer = this.buffers.get(id);
      if (ctx === null || synth === null || !ready || !sfxOn || buffer === undefined) return false;
      const gain = ctx.createGain();
      gain.gain.value = JINGLE_GAIN;
      gain.connect(synth.out);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.onended = () => release({ source, gain });
      source.start(ctx.currentTime + delay);
      return true;
    } catch {
      return false;
    }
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
    if (ctx === null) return;
    if (!engine.musicOn) this.stopAll();
    this.forget();
    // Paused (page hidden): everything keeps its place, the audio clock stands still.
    if (!engine.ready) return;

    if (engine.musicOn) {
      if (this.wanted === null) this.fadeTrack(ctx, FADE_OUT_S);
      else if (this.track?.id !== this.wanted) {
        const buffer = this.need(this.wanted, ctx);
        if (buffer !== null) {
          this.fadeTrack(ctx, FADE_S);
          this.track = this.start(this.wanted, buffer, ctx, ctx.currentTime + 0.05, FADE_S);
        } else if (this.failed.has(this.wanted)) this.fadeTrack(ctx, FADE_S);
      }
      this.syncLayer(ctx);
    }
    if (this.wantJingles && engine.sfxOn) {
      this.need('win', ctx);
      this.need('lose', ctx);
    }
    this.forget();
  }

  private syncLayer(ctx: AudioContext): void {
    const base = this.track;
    if (!this.wantFinal || base?.id !== 'battle') {
      if (this.layer !== null) fadeOut(this.layer, ctx, LAYER_FADE_S);
      this.layer = null;
    } else if (this.layer === null) {
      const buffer = this.need('final', ctx);
      if (buffer !== null) this.layer = this.start('final', buffer, ctx, base.origin, LAYER_FADE_S);
    }
  }

  private fadeTrack(ctx: AudioContext, seconds: number): void {
    // The layer belongs to its loop and goes with it.
    for (const p of [this.track, this.layer]) if (p !== null) fadeOut(p, ctx, seconds);
    this.track = null;
    this.layer = null;
  }

  /** Starts a loop that was (or will be) at its beginning at the audio time `origin`. */
  private start(
    id: MusicId,
    buffer: AudioBuffer,
    ctx: AudioContext,
    origin: number,
    fade: number,
  ): Playing | null {
    const out = this.engine.musicOut;
    if (out === null) return null;
    const { start = 0, seconds } = MUSIC_FILES[id];
    const when = Math.max(origin, ctx.currentTime + 0.05);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(1, when + fade);
    gain.connect(out);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = start;
    source.loopEnd = start + seconds;
    source.connect(gain);
    source.start(when, start + ((when - origin) % seconds));
    return { id, source, gain, origin };
  }

  /** The decoded piece, or null while it is loading (then `sync` is called again) or missing. */
  private need(id: MusicId, ctx: AudioContext): AudioBuffer | null {
    const buffer = this.buffers.get(id);
    if (buffer !== undefined) return buffer;
    if (!this.loading.has(id) && !this.failed.has(id)) {
      this.loading.add(id);
      void this.fetch(id, ctx).then((ok) => {
        this.loading.delete(id);
        if (!ok) this.failed.add(id);
        this.sync();
      });
    }
    return null;
  }

  private async fetch(id: MusicId, ctx: AudioContext): Promise<boolean> {
    try {
      const data = await this.load(id);
      if (data === null) return false;
      // Meanwhile the player may be somewhere else: do not decode for nothing.
      if (!this.isWanted(id)) return true;
      this.buffers.set(id, await decode(ctx, data));
      return true;
    } catch {
      return false;
    }
  }

  private isWanted(id: MusicId): boolean {
    if (id === 'win' || id === 'lose') return this.wantJingles && this.engine.sfxOn;
    if (!this.engine.musicOn) return false;
    if (id === 'final') return this.wantFinal && this.wanted === 'battle';
    return id === this.wanted;
  }

  /** Lets go of the decoded pieces nobody needs; a loop that fades out keeps its own until then. */
  private forget(): void {
    for (const id of this.buffers.keys()) if (!this.isWanted(id)) this.buffers.delete(id);
  }

  private stopAll(): void {
    for (const p of [this.track, this.layer]) {
      if (p === null) continue;
      p.source.onended = null;
      p.source.stop();
      release(p);
    }
    this.track = null;
    this.layer = null;
  }
}

function fadeOut(p: Playing, ctx: AudioContext, seconds: number): void {
  const now = ctx.currentTime;
  p.gain.gain.cancelScheduledValues(now);
  p.gain.gain.setValueAtTime(p.gain.gain.value, now);
  p.gain.gain.linearRampToValueAtTime(0, now + seconds);
  p.source.onended = () => release(p);
  p.source.stop(now + seconds + 0.05);
}

function release(p: Pick<Playing, 'source' | 'gain'>): void {
  try {
    p.source.disconnect();
    p.gain.disconnect();
    // Some browsers keep the big buffer as long as the node exists.
    p.source.buffer = null;
  } catch {
    // Already released.
  }
}
