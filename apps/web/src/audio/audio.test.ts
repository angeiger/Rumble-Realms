import type { BattleEvent } from '@rumble-realms/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CUE_IDS, CUES } from './cues.ts';
import { AudioEngine, volumeToGain } from './engine.ts';
import { cueForBattleEvent } from './events.ts';
import { FakeContext, fakeFactory } from './fakes.ts';
import { MAX_VOICES, RESERVE_VOICES, SfxPlayer } from './sfx.ts';
import {
  AUDIO_STORAGE_KEY,
  DEFAULT_AUDIO_SETTINGS,
  clampVolume,
  parseAudioSettings,
  useAudioSettings,
} from './settings.ts';

/** An engine with a running fake context (as after the first touch). */
function runningEngine(): { engine: AudioEngine; ctx: FakeContext } {
  const { factory, contexts } = fakeFactory(true);
  const engine = new AudioEngine(factory, () => 0.5);
  engine.setVolumes(1, true, 1, true);
  engine.unlock();
  return { engine, ctx: contexts[0] as FakeContext };
}

describe('engine', () => {
  it('creates no context before the first touch and one after it', () => {
    const { factory, contexts } = fakeFactory();
    const engine = new AudioEngine(factory);
    expect(contexts).toHaveLength(0);
    expect(engine.ready).toBe(false);
    engine.unlock();
    engine.unlock();
    expect(contexts).toHaveLength(1);
  });

  it('is ready only when the context runs (iOS: after resume from the touch)', async () => {
    const { factory, contexts } = fakeFactory(false);
    const engine = new AudioEngine(factory);
    const changes = vi.fn();
    engine.onChange(changes);
    engine.unlock();
    const ctx = contexts[0] as FakeContext;
    expect(ctx.resumeCalls).toBe(1);
    await Promise.resolve();
    expect(engine.ready).toBe(true);
    expect(changes).toHaveBeenCalled();
    // The system pauses the context (call, lock screen): the next touch wakes it up.
    ctx.state = 'interrupted';
    expect(engine.ready).toBe(false);
    engine.unlock();
    expect(ctx.resumeCalls).toBe(2);
    expect(engine.ready).toBe(true);
  });

  it('does not touch a running context again', () => {
    const { engine, ctx } = runningEngine();
    engine.unlock();
    expect(ctx.resumeCalls).toBe(0);
    expect(engine.ready).toBe(true);
  });

  it('survives missing Web Audio and a context that throws', () => {
    const none = new AudioEngine(() => null);
    expect(() => none.unlock()).not.toThrow();
    expect(none.ready).toBe(false);
    const broken = new AudioEngine(() => {
      throw new Error('blocked');
    });
    expect(() => broken.unlock()).not.toThrow();
    expect(broken.ready).toBe(false);
    expect(() => broken.setVolumes(1, true, 1, true)).not.toThrow();
    expect(() => broken.setHidden(true)).not.toThrow();
    const player = new SfxPlayer(broken);
    expect(player.play('click')).toBe(false);
  });

  it('pauses while the page is hidden and continues afterwards', () => {
    const { engine, ctx } = runningEngine();
    engine.setHidden(true);
    expect(ctx.suspendCalls).toBe(1);
    expect(engine.ready).toBe(false);
    engine.setHidden(false);
    expect(ctx.state).toBe('running');
    expect(engine.ready).toBe(true);
  });

  it('applies the volumes with a squared curve and mutes with the switches', () => {
    const { engine, ctx } = runningEngine();
    engine.setVolumes(0.5, true, 0.5, true);
    const [mixGain, sfx, music] = ctx.gains;
    expect(mixGain).toBeDefined();
    expect(sfx?.gain.value).toBeCloseTo(volumeToGain(0.5));
    expect(music?.gain.value).toBeGreaterThan(0);
    expect(music?.gain.value).toBeLessThan(sfx?.gain.value ?? 0);
    engine.setVolumes(0.5, false, 0.5, false);
    expect(sfx?.gain.value).toBe(0);
    expect(music?.gain.value).toBe(0);
    expect(engine.sfxOn).toBe(false);
    expect(engine.musicOn).toBe(false);
  });

  it('remembers volumes set before the context exists', () => {
    const { factory, contexts } = fakeFactory(true);
    const engine = new AudioEngine(factory);
    engine.setVolumes(0.6, true, 0.2, true);
    engine.unlock();
    const ctx = contexts[0] as FakeContext;
    expect(ctx.gains[1]?.gain.value).toBeCloseTo(0.36);
  });
});

describe('effects', () => {
  it('plays nothing before the audio is unlocked or while muted', () => {
    const { factory, contexts } = fakeFactory();
    const engine = new AudioEngine(factory);
    const player = new SfxPlayer(engine);
    expect(player.play('click')).toBe(false);
    engine.setVolumes(1, false, 1, true);
    engine.unlock();
    const ctx = contexts[0] as FakeContext;
    expect(player.play('click')).toBe(false);
    expect(ctx.sounds).toBe(0);
  });

  it('every cue makes sound, ends in finite time and releases its nodes', () => {
    for (const id of CUE_IDS) {
      const { engine, ctx } = runningEngine();
      const player = new SfxPlayer(engine, () => 0.5);
      expect(player.play(id), id).toBe(true);
      expect(ctx.sounds, id).toBeGreaterThan(0);
      for (const osc of ctx.oscillators) {
        expect(osc.startedAt).not.toBeNull();
        expect(osc.stoppedAt).toBeGreaterThan(osc.startedAt as number);
        expect(osc.stoppedAt).toBeLessThan(3);
        expect(osc.frequency.value).toBeGreaterThan(0);
        osc.onended?.();
        expect(osc.disconnected).toBe(true);
      }
    }
  });

  it('merges equal sounds within the gap and plays again afterwards', () => {
    const { engine, ctx } = runningEngine();
    const player = new SfxPlayer(engine);
    const gap = CUES.melee.gap;
    expect(player.play('melee')).toBe(true);
    const sounds = ctx.sounds;
    for (let i = 0; i < 50; i++) {
      ctx.currentTime += gap / 100;
      expect(player.play('melee')).toBe(false);
    }
    expect(ctx.sounds).toBe(sounds);
    expect(player.stats.merged).toBe(50);
    ctx.currentTime += gap;
    expect(player.play('melee')).toBe(true);
  });

  it('plays the merged crowd a little louder, but not without limit', () => {
    const peakOf = (merged: number): number => {
      const { engine, ctx } = runningEngine();
      const player = new SfxPlayer(engine, () => 0.5);
      player.play('death');
      for (let i = 0; i < merged; i++) player.play('death');
      ctx.currentTime += CUES.death.gap;
      const before = ctx.oscillators.length;
      player.play('death');
      const osc = ctx.oscillators[before] as { gainNode: { gain: { ramps: number[] } } };
      return Math.max(...osc.gainNode.gain.ramps);
    };
    const alone = peakOf(0);
    expect(peakOf(1)).toBeGreaterThan(alone);
    expect(peakOf(40)).toBeGreaterThan(peakOf(1));
    expect(peakOf(10000)).toBeLessThanOrEqual(alone * 1.6 + 1e-9);
  });

  it('limits the simultaneous battle voices and keeps a reserve for the interface', () => {
    const { engine, ctx } = runningEngine();
    const player = new SfxPlayer(engine, () => 0.5);
    const fightCues = CUE_IDS.filter((id) => CUES[id].priority === 0);
    let played = 0;
    // Many different battle sounds at the same moment (180 units).
    for (let i = 0; i < 180; i++) {
      if (player.play(fightCues[i % fightCues.length] as (typeof fightCues)[number])) played++;
      expect(player.activeVoices(ctx.currentTime)).toBeLessThanOrEqual(MAX_VOICES);
    }
    expect(played).toBe(MAX_VOICES);
    expect(player.stats.dropped + player.stats.merged).toBeGreaterThanOrEqual(180 - MAX_VOICES);
    // Interface and jingles still get through, up to the reserve.
    expect(player.play('myTurn')).toBe(true);
    expect(player.play('roundWin')).toBe(true);
    expect(player.activeVoices(ctx.currentTime)).toBeLessThanOrEqual(MAX_VOICES + RESERVE_VOICES);
    // Voices end: sounds can be played again.
    ctx.currentTime += 5;
    expect(player.activeVoices(ctx.currentTime)).toBe(0);
    expect(player.play('explosion')).toBe(true);
  });

  it('creates a bounded number of nodes for a huge fight', () => {
    const { engine, ctx } = runningEngine();
    const player = new SfxPlayer(engine);
    const before = ctx.sounds;
    for (let frame = 0; frame < 600; frame++) {
      ctx.currentTime = frame / 60;
      for (let i = 0; i < 40; i++) player.play(i % 2 === 0 ? 'melee' : 'death');
    }
    // Ten seconds of 40 events per frame: at most the voice cap's worth per cue length.
    const perSecond = (ctx.sounds - before) / 10;
    expect(perSecond).toBeLessThan(MAX_VOICES * 12);
  });

  it('varies the pitch a little per play', () => {
    const freq = (random: number): number => {
      const { engine, ctx } = runningEngine();
      const player = new SfxPlayer(engine, () => random);
      player.play('melee');
      return (ctx.oscillators[0] as { frequency: { value: number } }).frequency.value;
    };
    const low = freq(0);
    const high = freq(1);
    expect(high).toBeGreaterThan(low);
    expect(high / low).toBeLessThan(1.2);
  });

  it('delays a cue and keeps ordering of the merge check', () => {
    const { engine, ctx } = runningEngine();
    const player = new SfxPlayer(engine);
    ctx.currentTime = 10;
    expect(player.play('lifeLost', 0.7)).toBe(true);
    const osc = ctx.oscillators[0];
    expect(osc?.startedAt).toBeGreaterThanOrEqual(10.7);
  });

  it('knows when only a click sounded', () => {
    const { engine, ctx } = runningEngine();
    const player = new SfxPlayer(engine);
    player.play('click');
    expect(player.quietFor(0.1)).toBe(true);
    ctx.currentTime = 1;
    player.play('play');
    expect(player.quietFor(0.1)).toBe(false);
    ctx.currentTime = 1.2;
    expect(player.quietFor(0.1)).toBe(true);
  });
});

describe('battle events', () => {
  const events: Record<BattleEvent['type'], BattleEvent> = {
    attack: { type: 'attack', unit: 1, target: 2 },
    shot: { type: 'shot', id: 1, unit: 1, target: 2, impactTick: 5 },
    lob: { type: 'lob', id: 1, unit: 1, x: 0, y: 0, impactTick: 5 },
    impact: { type: 'impact', kind: 'shell', unit: 1, x: 0, y: 0, radius: 1000 },
    summon: { type: 'summon', unit: 1, summoner: 2, card: 'skeleton', x: 0, y: 0 },
    damage: { type: 'damage', unit: 1, amount: 3 },
    heal: { type: 'heal', unit: 1, target: 2, amount: 3 },
    death: { type: 'death', unit: 1 },
    explosion: { type: 'explosion', unit: 1, x: 0, y: 0, radius: 1000 },
    jump: { type: 'jump', unit: 1, fromX: 0, fromY: 0, x: 1, y: 1 },
    zone: { type: 'zone', kind: 'spores', id: 1, x: 0, y: 0, radius: 1000, endTick: 9 },
    breath: { type: 'breath', unit: 1, x: 0, y: 0, target: 2, tx: 1, ty: 1, range: 3 },
  };

  it('gives every event type a sound, except the damage numbers', () => {
    for (const [type, event] of Object.entries(events)) {
      const cue = cueForBattleEvent(event);
      if (type === 'damage') expect(cue).toBeNull();
      else expect(cue, type).not.toBeNull();
    }
    expect(cueForBattleEvent(events.attack)).toBe('melee');
    expect(cueForBattleEvent(events.heal)).toBe('heal');
    expect(cueForBattleEvent(events.death)).toBe('death');
    expect(cueForBattleEvent(events.explosion)).toBe('explosion');
    expect(cueForBattleEvent(events.jump)).toBe('jump');
    expect(cueForBattleEvent(events.breath)).toBe('fire');
  });

  it('chooses the shot sound by the shooter', () => {
    const shot = events.shot;
    expect(cueForBattleEvent(shot, 'archer')).toBe('arrow');
    expect(cueForBattleEvent(shot, 'musketeer')).toBe('gun');
    expect(cueForBattleEvent(shot, 'pyromancer')).toBe('fire');
    expect(cueForBattleEvent(shot, 'frost_shaman')).toBe('magic');
    expect(cueForBattleEvent(shot)).toBe('arrow');
  });

  it('chooses the impact sound by its kind', () => {
    const kind = (k: 'shell' | 'splash' | 'quake' | 'nova' | 'meteor') =>
      cueForBattleEvent({ type: 'impact', kind: k, unit: 1, x: 0, y: 0, radius: 1 });
    expect(kind('shell')).toBe('blast');
    expect(kind('quake')).toBe('quake');
    expect(kind('nova')).toBe('nova');
    expect(kind('meteor')).toBe('explosion');
  });
});

describe('settings', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    useAudioSettings.setState({ ...DEFAULT_AUDIO_SETTINGS });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('has defaults with both channels on', () => {
    expect(DEFAULT_AUDIO_SETTINGS.sfxOn).toBe(true);
    expect(DEFAULT_AUDIO_SETTINGS.musicOn).toBe(true);
    expect(DEFAULT_AUDIO_SETTINGS.musicVolume).toBeLessThanOrEqual(
      DEFAULT_AUDIO_SETTINGS.sfxVolume,
    );
  });

  it('saves changes in the browser and reads them again', async () => {
    const s = useAudioSettings.getState();
    s.setSfxVolume(0.3);
    s.setMusicOn(false);
    const saved = JSON.parse(store.get(AUDIO_STORAGE_KEY) as string) as {
      state: Record<string, unknown>;
    };
    expect(saved.state).toEqual({ sfxOn: true, sfxVolume: 0.3, musicOn: false, musicVolume: 0.6 });
    const written = store.get(AUDIO_STORAGE_KEY) as string;
    useAudioSettings.setState({ ...DEFAULT_AUDIO_SETTINGS });
    store.set(AUDIO_STORAGE_KEY, written);
    await useAudioSettings.persist.rehydrate();
    expect(useAudioSettings.getState().sfxVolume).toBe(0.3);
    expect(useAudioSettings.getState().musicOn).toBe(false);
  });

  it('clamps volumes and ignores damaged saved data', async () => {
    const s = useAudioSettings.getState();
    s.setSfxVolume(7);
    expect(useAudioSettings.getState().sfxVolume).toBe(1);
    s.setMusicVolume(-2);
    expect(useAudioSettings.getState().musicVolume).toBe(0);
    s.setSfxVolume(Number.NaN);
    expect(useAudioSettings.getState().sfxVolume).toBe(DEFAULT_AUDIO_SETTINGS.sfxVolume);
    expect(clampVolume('loud', 0.4)).toBe(0.4);
    expect(parseAudioSettings(null)).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(parseAudioSettings({ sfxOn: 'yes', musicVolume: 9 })).toEqual({
      ...DEFAULT_AUDIO_SETTINGS,
      musicVolume: 1,
    });
    store.set(AUDIO_STORAGE_KEY, '{"state":{"sfxVolume":"x","musicOn":false},"version":1}');
    await useAudioSettings.persist.rehydrate();
    expect(useAudioSettings.getState().sfxVolume).toBe(DEFAULT_AUDIO_SETTINGS.sfxVolume);
    expect(useAudioSettings.getState().musicOn).toBe(false);
  });

  it('works without any storage', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(() => useAudioSettings.getState().setSfxOn(false)).not.toThrow();
    expect(useAudioSettings.getState().sfxOn).toBe(false);
  });
});
