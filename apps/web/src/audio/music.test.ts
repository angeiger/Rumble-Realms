import { describe, expect, it } from 'vitest';
import { AudioEngine } from './engine.ts';
import { FakeContext, fakeFactory } from './fakes.ts';
import { FADE_S, LOOKAHEAD_S, MusicPlayer, StepClock, TIMER_MS, type Timers } from './music.ts';
import { TRACK_IDS, compileTrack, getTrack, trackSource } from './musicData.ts';
import { noteToMidi, parseBar } from './notes.ts';

describe('notes', () => {
  it('names notes the usual way', () => {
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('F#5')).toBe(78);
    expect(noteToMidi('Bb3')).toBe(58);
    expect(() => noteToMidi('H4')).toThrow();
  });

  it('parses bars and insists on full bars', () => {
    expect(parseBar('E5/2 r/2 G5/4 C5/8')).toEqual([
      { step: 0, midi: 76, len: 2 },
      { step: 2, midi: 0, len: 2 },
      { step: 4, midi: 79, len: 4 },
      { step: 8, midi: 72, len: 8 },
    ]);
    expect(() => parseBar('E5/2 G5/2')).toThrow();
    expect(() => parseBar('E5 G5/16')).toThrow();
  });
});

describe('music data', () => {
  it('has two loops of whole bars with all layers filled', () => {
    expect(TRACK_IDS).toEqual(['menu', 'battle']);
    for (const id of TRACK_IDS) {
      const track = getTrack(id);
      expect(track.loopSteps % 16).toBe(0);
      expect(track.loopSteps).toBeGreaterThanOrEqual(64);
      const seconds = track.loopSteps * track.stepSeconds;
      expect(seconds, id).toBeGreaterThan(8);
      expect(seconds, id).toBeLessThan(30);
      expect(track.lead.some((m) => m > 0)).toBe(true);
      expect(track.bass.some((m) => m > 0)).toBe(true);
      expect(track.arp.some((m) => m > 0)).toBe(true);
      expect(track.drums.some((d) => d > 0)).toBe(true);
      // Every note has a length and lies in a playable range.
      for (let i = 0; i < track.loopSteps; i++) {
        for (const [midi, len] of [
          [track.lead[i], track.leadLen[i]],
          [track.bass[i], track.bassLen[i]],
        ] as const) {
          if ((midi as number) > 0) {
            expect(midi as number).toBeGreaterThanOrEqual(28);
            expect(midi as number).toBeLessThanOrEqual(96);
            expect(len as number).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('the battle loop is faster than the menu loop', () => {
    expect(getTrack('battle').stepSeconds).toBeLessThan(getTrack('menu').stepSeconds);
  });

  it('refuses layers of different length', () => {
    const src = trackSource('menu');
    expect(() => compileTrack('menu', { ...src, bass: src.bass.slice(1) })).toThrow();
    expect(() => compileTrack('menu', { ...src, kick: 'k' })).toThrow();
  });
});

describe('step clock', () => {
  it('hands out every step once, in order, without gaps, at the exact time', () => {
    const clock = new StepClock(10, 0.125);
    const seen: { step: number; time: number }[] = [];
    // Irregular wake-ups: 5 ms to 90 ms apart (a busy page), as long as the look-ahead lasts.
    let now = 9.9;
    let seed = 7;
    for (let i = 0; i < 2000; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      now += 0.005 + (seed % 85) / 1000;
      clock.tick(now, LOOKAHEAD_S, (step, time) => seen.push({ step, time }));
    }
    expect(clock.skipped).toBe(0);
    expect(seen.length).toBeGreaterThan(500);
    seen.forEach((s, i) => {
      expect(s.step).toBe(i);
      expect(s.time).toBeCloseTo(10 + i * 0.125, 9);
    });
    expect(clock.nextStep).toBe(seen.length);
  });

  it('skips steps that are long past instead of playing them late or twice', () => {
    const clock = new StepClock(0, 0.1);
    const seen: number[] = [];
    clock.tick(0, LOOKAHEAD_S, (s) => seen.push(s));
    expect(seen).toEqual([0, 1]);
    // The page froze for 3 seconds.
    clock.tick(3, LOOKAHEAD_S, (s) => seen.push(s));
    expect(clock.skipped).toBeGreaterThan(20);
    expect(seen.slice(2).every((s) => s >= 28)).toBe(true);
    expect(new Set(seen).size).toBe(seen.length);
  });
});

/** Timers that run only when the test says so. */
function fakeTimers(): Timers & { active: () => boolean; fire: () => void } {
  let fn: (() => void) | null = null;
  return {
    set: (f) => {
      fn = f;
      return 1;
    },
    clear: () => {
      fn = null;
    },
    active: () => fn !== null,
    fire: () => fn?.(),
  };
}

function setup(): {
  engine: AudioEngine;
  ctx: FakeContext;
  music: MusicPlayer;
  timers: ReturnType<typeof fakeTimers>;
} {
  const { factory, contexts } = fakeFactory(true);
  const engine = new AudioEngine(factory, () => 0.5);
  const timers = fakeTimers();
  const music = new MusicPlayer(engine, timers);
  engine.setVolumes(1, true, 1, true);
  engine.unlock();
  return { engine, ctx: contexts[0] as FakeContext, music, timers };
}

/** Advances the audio clock in timer steps and wakes the scheduler each time. */
function run(ctx: FakeContext, music: MusicPlayer, seconds: number): void {
  const end = ctx.currentTime + seconds;
  while (ctx.currentTime < end) {
    ctx.currentTime += TIMER_MS / 1000;
    music.pump();
  }
}

describe('music player', () => {
  it('waits for the first touch, then starts the wanted loop', () => {
    const { factory, contexts } = fakeFactory(true);
    const engine = new AudioEngine(factory);
    const timers = fakeTimers();
    const music = new MusicPlayer(engine, timers);
    engine.setVolumes(1, true, 1, true);
    music.setTrack('menu');
    expect(timers.active()).toBe(false);
    expect(music.playingTrack).toBeNull();
    engine.unlock();
    expect(music.playingTrack).toBe('menu');
    expect(timers.active()).toBe(true);
    expect((contexts[0] as FakeContext).sounds).toBe(0);
  });

  it('schedules the loop with a steady beat and no double notes', () => {
    const { ctx, music } = setup();
    music.setTrack('menu');
    const track = getTrack('menu');
    run(ctx, music, track.loopSteps * track.stepSeconds * 2);
    // Everything was scheduled ahead of the audio clock, never in the past.
    const starts = ctx.oscillators.map((o) => o.startedAt as number);
    expect(starts.length).toBeGreaterThan(50);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(0.08 - 1e-9);
    // Steps are consecutive: the scheduler handed over every step of two loops exactly once.
    const steps = Math.round((ctx.currentTime + LOOKAHEAD_S - 0.08) / track.stepSeconds);
    expect(Math.abs(music.scheduledSteps - steps)).toBeLessThanOrEqual(2);
    // Equal notes in equal loops sound at equal distances: the loop repeats exactly.
    const loopS = track.loopSteps * track.stepSeconds;
    const kicks = ctx.oscillators
      .filter((o) => o.frequency.value === 150)
      .map((o) => o.startedAt as number);
    expect(kicks.length).toBeGreaterThan(8);
    for (const k of kicks) {
      if (k + loopS < ctx.currentTime) {
        expect(kicks.some((o) => Math.abs(o - (k + loopS)) < 1e-6)).toBe(true);
      }
    }
  });

  it('cross-fades to the other loop and releases the old one', () => {
    const { engine, ctx, music } = setup();
    music.setTrack('menu');
    run(ctx, music, 2);
    const menuGain = ctx.gains.find((g) => g.connected.includes(engine.musicOut));
    if (menuGain === undefined) throw new Error('no loop gain');
    music.setTrack('battle');
    expect(music.playingTrack).toBe('battle');
    run(ctx, music, FADE_S + 1);
    expect(menuGain.disconnected).toBe(true);
    // Only the battle loop keeps being scheduled.
    const before = ctx.oscillators.length;
    run(ctx, music, 1);
    expect(ctx.oscillators.length).toBeGreaterThan(before);
  });

  it('silence stops the timer once the fade is over', () => {
    const { ctx, music, timers } = setup();
    music.setTrack('battle');
    run(ctx, music, 1);
    music.setTrack(null);
    expect(music.playingTrack).toBeNull();
    expect(timers.active()).toBe(true);
    run(ctx, music, FADE_S + 1);
    expect(timers.active()).toBe(false);
  });

  it('stops at once when the music is switched off and starts again when switched on', () => {
    const { engine, ctx, music, timers } = setup();
    music.setTrack('menu');
    run(ctx, music, 1);
    engine.setVolumes(1, true, 1, false);
    expect(timers.active()).toBe(false);
    expect(music.playingTrack).toBeNull();
    const count = ctx.oscillators.length;
    run(ctx, music, 1);
    expect(ctx.oscillators.length).toBe(count);
    engine.setVolumes(1, true, 1, true);
    expect(music.playingTrack).toBe('menu');
    expect(timers.active()).toBe(true);
  });

  it('pauses while the page is hidden and continues where it was', () => {
    const { engine, ctx, music, timers } = setup();
    music.setTrack('menu');
    run(ctx, music, 1);
    engine.setHidden(true);
    expect(timers.active()).toBe(false);
    expect(music.playingTrack).toBe('menu');
    engine.setHidden(false);
    expect(timers.active()).toBe(true);
    const steps = music.scheduledSteps;
    run(ctx, music, 1);
    expect(music.scheduledSteps).toBeGreaterThan(steps);
  });

  it('never throws, even if the audio nodes fail', () => {
    const { ctx, music } = setup();
    music.setTrack('menu');
    (ctx as unknown as { createOscillator: () => never }).createOscillator = () => {
      throw new Error('boom');
    };
    expect(() => run(ctx, music, 1)).not.toThrow();
  });
});
