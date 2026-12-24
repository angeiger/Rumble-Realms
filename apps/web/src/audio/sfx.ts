/**
 * Plays the effects: merges equal sounds that come in quick succession, keeps the number of
 * simultaneous voices fixed and varies the pitch a little. One "voice" is one cue that is
 * still sounding; a cue is built from one to five oscillators or noise sources.
 */
import { CUES, type CueId } from './cues.ts';
import type { AudioEngine } from './engine.ts';

/** Most simultaneous battle voices (D-100); more are dropped. */
export const MAX_VOICES = 12;
/** Interface sounds and jingles may use a few more, so that a big fight cannot silence them. */
export const RESERVE_VOICES = 4;
/** A merged sound becomes at most this much louder. */
const MAX_CROWD_BOOST = 1.6;

export interface SfxStats {
  played: number;
  merged: number;
  dropped: number;
}

export class SfxPlayer {
  readonly stats: SfxStats = { played: 0, merged: 0, dropped: 0 };
  private readonly lastAt = new Map<CueId, number>();
  /** Audio time of the last play of anything but the button click. */
  private lastOtherAt = -Infinity;
  private readonly crowd = new Map<CueId, number>();
  /** End times of the voices; a slot is free once its time has passed. Fixed size. */
  private readonly voiceEnds = new Float64Array(MAX_VOICES + RESERVE_VOICES);

  private readonly engine: AudioEngine;
  private readonly random: () => number;

  constructor(engine: AudioEngine, random: () => number = Math.random) {
    this.engine = engine;
    this.random = random;
  }

  /** Number of voices still sounding at audio time `now`. */
  activeVoices(now: number): number {
    let n = 0;
    for (let i = 0; i < this.voiceEnds.length; i++) if ((this.voiceEnds[i] as number) > now) n++;
    return n;
  }

  /** Nothing but a button click sounded during the last `seconds` of audio time. */
  quietFor(seconds: number): boolean {
    const ctx = this.engine.context;
    return ctx === null || ctx.currentTime - this.lastOtherAt >= seconds;
  }

  /** Plays `id` now (or `delay` seconds later). Returns false if it was merged or dropped. */
  play(id: CueId, delay = 0): boolean {
    const engine = this.engine;
    if (!engine.ready || !engine.sfxOn) return false;
    const synth = engine.synth;
    const ctx = engine.context;
    if (synth === null || ctx === null) return false;
    const cue = CUES[id];
    const now = ctx.currentTime;
    const start = now + delay;

    const last = this.lastAt.get(id);
    if (last !== undefined && start - last < cue.gap && start >= last) {
      // Equal sound just played: let the next one carry the crowd instead.
      this.crowd.set(id, (this.crowd.get(id) ?? 0) + 1);
      this.stats.merged++;
      return false;
    }

    const limit = cue.priority === 1 ? MAX_VOICES + RESERVE_VOICES : MAX_VOICES;
    let slot = -1;
    let active = 0;
    for (let i = 0; i < this.voiceEnds.length; i++) {
      if ((this.voiceEnds[i] as number) > now) active++;
      else if (slot < 0) slot = i;
    }
    if (active >= limit || slot < 0) {
      this.stats.dropped++;
      return false;
    }

    const merged = this.crowd.get(id) ?? 0;
    this.crowd.set(id, 0);
    const boost = Math.min(MAX_CROWD_BOOST, 1 + cue.crowd * Math.log2(1 + merged) * 0.5);
    const rate = 1 + (this.random() * 2 - 1) * cue.pitchVar;
    const length = cue.fn(synth, start + 0.003, cue.gain * boost, rate);
    this.voiceEnds[slot] = start + length;
    this.lastAt.set(id, start);
    if (id !== 'click') this.lastOtherAt = now;
    this.stats.played++;
    return true;
  }
}
