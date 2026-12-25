import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from './engine.ts';
import { FakeContext, FakeGain, fakeFactory, type FakeBufferSource } from './fakes.ts';
import { FADE_OUT_S, FADE_S, MusicPlayer } from './music.ts';
import { MUSIC_FILES, type MusicId } from './musicFiles.ts';
import { midiToHz, noteToMidi } from './notes.ts';

describe('notes', () => {
  it('names notes the usual way', () => {
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('F#5')).toBe(78);
    expect(noteToMidi('Bb3')).toBe(58);
    expect(() => noteToMidi('H4')).toThrow();
    expect(midiToHz(69)).toBe(440);
  });
});

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const bytes = (text: string): ArrayBuffer => new TextEncoder().encode(text).buffer as ArrayBuffer;

function setup(load?: (id: MusicId) => Promise<ArrayBuffer | null>) {
  const { factory, contexts } = fakeFactory(true);
  const engine = new AudioEngine(factory, () => 0.5);
  const loader = vi.fn(load ?? ((id: MusicId) => Promise.resolve(bytes(id))));
  const music = new MusicPlayer(engine, loader);
  engine.setVolumes(1, true, 1, true);
  engine.unlock();
  return { engine, ctx: contexts[0] as FakeContext, music, loader };
}

const nameOf = (s: FakeBufferSource | undefined): string | undefined =>
  (s?.buffer as { name: string } | null | undefined)?.name;
const fadeOf = (s: FakeBufferSource): number[] => (s.connected[0] as FakeGain).gain.ramps;

describe('music player', () => {
  it('loads nothing before the first touch, then starts the wanted loop', async () => {
    const { factory, contexts } = fakeFactory(true);
    const engine = new AudioEngine(factory);
    const load = vi.fn(() => Promise.resolve(bytes('menu')));
    const music = new MusicPlayer(engine, load);
    engine.setVolumes(1, true, 1, true);
    music.setTrack('menu');
    await settle();
    expect(load).not.toHaveBeenCalled();
    engine.unlock();
    expect(music.playingTrack).toBeNull();
    await settle();
    expect(music.playingTrack).toBe('menu');
    expect(contexts[0]?.sources).toHaveLength(1);
  });

  it('repeats exactly the loop, not the margins of the file', async () => {
    const { ctx, music, engine } = setup();
    music.setTrack('battle');
    await settle();
    const [source] = ctx.sources as [FakeBufferSource];
    const { start, seconds } = MUSIC_FILES.battle;
    expect(source.loop).toBe(true);
    expect(source.loopStart).toBe(start);
    expect(source.loopEnd - source.loopStart).toBeCloseTo(seconds, 9);
    expect(source.offset).toBe(start);
    expect(fadeOf(source)).toEqual([1]);
    expect((source.connected[0] as FakeGain).connected).toContain(engine.musicOut);
  });

  it('keeps the old loop until the new one is ready, then cross-fades and lets go of it', async () => {
    const { ctx, music, loader } = setup();
    music.setTrack('menu');
    await settle();
    let arrive: (data: ArrayBuffer) => void = () => undefined;
    loader.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
    ctx.currentTime = 10;
    music.setTrack('battle');
    await settle();
    const [menu] = ctx.sources as [FakeBufferSource];
    expect(music.playingTrack).toBe('menu');
    expect(menu.stoppedAt).toBeNull();

    arrive(bytes('battle'));
    await settle();
    expect(music.playingTrack).toBe('battle');
    expect(music.loaded).toEqual(['battle']);
    expect(fadeOf(menu)).toEqual([1, 0]);
    expect(menu.stoppedAt).toBeCloseTo(10 + FADE_S, 0);
    menu.onended?.();
    expect(menu.disconnected).toBe(true);
    expect(menu.buffer).toBeNull();
  });

  it('does not decode what nobody wants any more', async () => {
    const { ctx, music, loader } = setup();
    let arrive: (data: ArrayBuffer) => void = () => undefined;
    loader.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
    music.setTrack('battle');
    music.setTrack('menu');
    arrive(bytes('battle'));
    await settle();
    expect(ctx.decoded).toEqual(['menu']);
    expect(music.playingTrack).toBe('menu');
    expect(ctx.sources).toHaveLength(1);
  });

  it('fades out quickly into silence', async () => {
    const { ctx, music } = setup();
    music.setTrack('battle');
    await settle();
    ctx.currentTime = 5;
    music.setTrack(null);
    expect(music.playingTrack).toBeNull();
    expect(music.loaded).toEqual([]);
    expect(ctx.sources[0]?.stoppedAt).toBeCloseTo(5 + FADE_OUT_S, 0);
  });

  it('the extra layer runs in step with the battle loop and goes with it', async () => {
    const { ctx, music } = setup();
    music.setFinal(true);
    music.setTrack('menu');
    await settle();
    expect(music.finalLayerOn).toBe(false);
    music.setFinal(false);
    music.setTrack('battle');
    await settle();
    const base = ctx.sources[1] as FakeBufferSource;
    const { seconds } = MUSIC_FILES.battle;
    // In the third round of the loop.
    ctx.currentTime = 2 * seconds + 7;
    music.setFinal(true);
    await settle();
    const layer = ctx.sources[2] as FakeBufferSource;
    expect(nameOf(layer)).toBe('final');
    const place = (s: FakeBufferSource, t: number): number =>
      ((s.offset ?? 0) - s.loopStart + t - (s.startedAt ?? 0)) % seconds;
    const later = ctx.currentTime + 3;
    expect(place(layer, later)).toBeCloseTo(place(base, later), 6);

    music.setFinal(false);
    expect(music.finalLayerOn).toBe(false);
    expect(music.playingTrack).toBe('battle');
    expect(music.loaded).toEqual(['battle']);
    music.setFinal(true);
    await settle();
    music.setTrack(null);
    expect(music.finalLayerOn).toBe(false);
    expect(ctx.sources.every((s) => s.stoppedAt !== null)).toBe(true);
  });

  it('stops at once when the music is switched off and starts again when switched on', async () => {
    const { engine, ctx, music, loader } = setup();
    music.setTrack('menu');
    await settle();
    engine.setVolumes(1, true, 1, false);
    expect(music.playingTrack).toBeNull();
    expect(music.loaded).toEqual([]);
    expect(ctx.sources[0]?.disconnected).toBe(true);
    music.setTrack('battle');
    await settle();
    expect(loader).toHaveBeenCalledTimes(1);
    engine.setVolumes(1, true, 1, true);
    await settle();
    expect(music.playingTrack).toBe('battle');
  });

  it('keeps its place while the page is hidden', async () => {
    const { engine, ctx, music } = setup();
    music.setTrack('menu');
    await settle();
    engine.setHidden(true);
    engine.setHidden(false);
    await settle();
    expect(music.playingTrack).toBe('menu');
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.sources[0]?.stoppedAt).toBeNull();
  });

  it('is silent without the file, does not ask again and again, and never throws', async () => {
    const { engine, ctx, music, loader } = setup((id) =>
      id === 'battle' ? Promise.resolve(null) : Promise.resolve(bytes(id)),
    );
    music.setTrack('menu');
    await settle();
    music.setTrack('battle');
    await settle();
    expect(music.playingTrack).toBeNull();
    expect(ctx.sources[0]?.stoppedAt).not.toBeNull();
    engine.setVolumes(1, true, 0.5, true);
    await settle();
    expect(loader).toHaveBeenCalledTimes(2);
    // The next change is a new chance.
    music.setTrack('battle');
    await settle();
    expect(loader).toHaveBeenCalledTimes(3);
  });

  it('survives a damaged file and a net that fails', async () => {
    const broken = setup(() => Promise.resolve(bytes('broken')));
    broken.music.setTrack('menu');
    await settle();
    expect(broken.music.playingTrack).toBeNull();
    const offline = setup(() => Promise.reject(new Error('offline')));
    offline.music.setTrack('menu');
    await settle();
    expect(offline.music.playingTrack).toBeNull();
  });
});

describe('jingles', () => {
  it('are kept ready during a match and play as effects', async () => {
    const { engine, ctx, music } = setup();
    expect(music.playJingle('win')).toBe(false);
    engine.setVolumes(1, true, 1, false);
    music.setJinglesReady(true);
    await settle();
    expect(music.loaded.sort()).toEqual(['lose', 'win']);
    ctx.currentTime = 4;
    expect(music.playJingle('win', 0.2)).toBe(true);
    const source = ctx.sources[0] as FakeBufferSource;
    expect(nameOf(source)).toBe('win');
    expect(source.loop).toBe(false);
    expect(source.startedAt).toBeCloseTo(4.2);
    expect((source.connected[0] as FakeGain).connected).toContain(engine.synth?.out);
    source.onended?.();
    expect(source.disconnected).toBe(true);
    music.setJinglesReady(false);
    expect(music.loaded).toEqual([]);
  });

  it('stay silent when the effects are off', async () => {
    const { engine, music, loader } = setup();
    engine.setVolumes(1, false, 1, true);
    music.setJinglesReady(true);
    await settle();
    expect(loader).not.toHaveBeenCalled();
    expect(music.playJingle('lose')).toBe(false);
  });
});

describe('without decodeAudioData promises (old Safari)', () => {
  afterEach(() => vi.restoreAllMocks());
  it('uses the callbacks', async () => {
    const { ctx, music } = setup();
    vi.spyOn(ctx, 'decodeAudioData').mockImplementation(((
      _: ArrayBuffer,
      done: (b: unknown) => void,
    ) => done({ name: 'menu' })) as never);
    music.setTrack('menu');
    await settle();
    expect(music.playingTrack).toBe('menu');
  });
});
