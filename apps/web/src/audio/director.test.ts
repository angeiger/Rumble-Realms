import type { RoundOutcome } from '@rumble-realms/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from '../game/store.ts';
import type { GameSession, SessionPhase, SessionSnapshot } from '../game/types.ts';
import { UNLOCK_EVENTS, isSoundButton, startAudio, type DocumentLike } from './director.ts';
import { AudioEngine } from './engine.ts';
import { cuesForSnapshot, isFinalPhase, jingleFor, musicFor } from './events.ts';
import { FakeContext, fakeFactory } from './fakes.ts';
import type { Audio } from './instance.ts';
import { MusicPlayer } from './music.ts';
import { DEFAULT_AUDIO_SETTINGS, useAudioSettings } from './settings.ts';
import { SfxPlayer } from './sfx.ts';

function snap(over: Partial<SessionSnapshot> = {}): SessionSnapshot {
  const player = { name: 'x', isBot: false, deck: [], levels: {}, upgrades: {} };
  return {
    phase: 'draft',
    round: 1,
    me: 0,
    players: [player, player],
    lives: [3, 3],
    turn: null,
    picksLeft: [2, 2],
    offer: null,
    lastPick: null,
    roundResult: null,
    winner: null,
    speed: 1,
    activeUpgrades: [{}, {}],
    drums: [0, 0],
    ...over,
  } as SessionSnapshot;
}

const pick = (kind: 'spawn' | 'double' | 'upgrade' = 'spawn'): SessionSnapshot['lastPick'] => ({
  player: 0,
  slot: 0,
  kind,
  card: 'archer',
  spawned: [1],
  forfeited: 0,
});

const outcome = (winner: 0 | 1 | 'draw', lives: [number, number]): RoundOutcome =>
  ({ round: 1, result: { winner, reason: 'wipe' }, lives }) as unknown as RoundOutcome;

const cues = (a: SessionSnapshot | null, b: SessionSnapshot): string[] =>
  cuesForSnapshot(a, b).map((r) => r.cue);

describe('sounds for the match', () => {
  it('announces the own turn once', () => {
    const waiting = snap({ turn: 1 });
    const mine = snap({ turn: 0 });
    expect(cues(waiting, mine)).toEqual(['myTurn']);
    expect(cues(null, mine)).toEqual(['myTurn']);
    expect(cues(mine, snap({ turn: 0, picksLeft: [2, 2] }))).toEqual([]);
    expect(cues(mine, waiting)).toEqual([]);
  });

  it('sounds for a card played, special cards differently', () => {
    const before = snap({ turn: 0, picksLeft: [2, 2] });
    expect(cues(before, snap({ turn: 1, picksLeft: [1, 2], lastPick: pick() }))).toEqual(['play']);
    expect(cues(before, snap({ turn: 1, picksLeft: [1, 2], lastPick: pick('double') }))).toEqual([
      'special',
    ]);
    expect(cues(before, snap({ turn: 1, picksLeft: [1, 2], lastPick: pick('upgrade') }))).toEqual([
      'special',
    ]);
  });

  it('the last pick of the round: card sound and the start of the fight', () => {
    const before = snap({ turn: 0, picksLeft: [1, 0] });
    const intro = snap({ phase: 'intro', picksLeft: [0, 0], lastPick: pick() });
    expect(cues(before, intro)).toEqual(['play', 'battleStart']);
  });

  it('plays nothing for a snapshot that changed nothing audible', () => {
    const a = snap({ turn: 1, lastPick: pick() });
    expect(cues(a, snap({ turn: 1, lastPick: pick() }))).toEqual([]);
  });

  it('round result: win, loss, draw, and a lost life a moment later', () => {
    const battle = snap({ phase: 'battle' });
    const win = snap({ phase: 'roundEnd', roundResult: outcome(0, [3, 2]), lives: [3, 2] });
    expect(cues(battle, win)).toEqual(['roundWin']);
    const loss = snap({ phase: 'roundEnd', roundResult: outcome(1, [2, 3]), lives: [2, 3] });
    const out = cuesForSnapshot(battle, loss);
    expect(out.map((r) => r.cue)).toEqual(['roundLose', 'lifeLost']);
    expect(out[1]?.delay).toBeGreaterThan(0.3);
    const draw = snap({ phase: 'roundEnd', roundResult: outcome('draw', [3, 3]) });
    expect(cues(battle, draw)).toEqual(['roundDraw']);
  });

  it('match result: won, lost, draw', () => {
    const end = (winner: 0 | 1 | 'draw') =>
      snap({ phase: 'finished', winner, roundResult: outcome(winner, [3, 0]) });
    const before = snap({ phase: 'roundEnd', roundResult: outcome(0, [3, 0]), lives: [3, 0] });
    expect(cues(before, end(0))).toEqual(['matchWin']);
    expect(cues(before, end(1))).toEqual(['matchLose']);
    expect(cues(before, end('draw'))).toEqual(['roundDraw']);
  });

  it('the other side seen from the second player', () => {
    const me1 = snap({ me: 1, phase: 'roundEnd', roundResult: outcome(1, [2, 3]) });
    expect(cues(snap({ me: 1, phase: 'battle' }), me1)).toEqual(['roundWin']);
  });

  it('chooses the music by screen and phase', () => {
    const phases: SessionPhase[] = ['draft', 'intro', 'battle', 'roundEnd'];
    expect(musicFor('menu', null)).toBe('menu');
    expect(musicFor('menu', 'finished')).toBe('menu');
    for (const p of phases) expect(musicFor('battle', p)).toBe('battle');
    expect(musicFor('battle', null)).toBe('battle');
    expect(musicFor('battle', 'finished')).toBeNull();
  });

  it('knows the deciding phase: somebody has one life left', () => {
    expect(isFinalPhase(null)).toBe(false);
    expect(isFinalPhase(snap({ lives: [3, 2] }))).toBe(false);
    expect(isFinalPhase(snap({ lives: [3, 1] }))).toBe(true);
    expect(isFinalPhase(snap({ phase: 'battle', lives: [1, 1] }))).toBe(true);
    expect(isFinalPhase(snap({ phase: 'finished', lives: [1, 0] }))).toBe(false);
  });

  it('has an orchestral jingle for the end of the match only', () => {
    expect(jingleFor('matchWin')).toBe('win');
    expect(jingleFor('matchLose')).toBe('lose');
    expect(jingleFor('roundWin')).toBeNull();
    expect(jingleFor('click')).toBeNull();
  });
});

describe('buttons', () => {
  const el = (over: Record<string, unknown> = {}, offSection = false): unknown => {
    const self: Record<string, unknown> = {
      disabled: false,
      getAttribute: () => null,
      closest: (sel: string) => (sel === '[data-sfx="off"]' ? (offSection ? {} : null) : self),
      ...over,
    };
    return self;
  };
  it('sounds for enabled buttons only', () => {
    expect(isSoundButton(el())).toBe(true);
    expect(isSoundButton(el({ disabled: true }))).toBe(false);
    expect(isSoundButton(el({ getAttribute: () => 'true' }))).toBe(false);
    expect(isSoundButton(el({}, true))).toBe(false);
    expect(isSoundButton({ closest: () => null })).toBe(false);
    expect(isSoundButton(null)).toBe(false);
    expect(isSoundButton({})).toBe(false);
  });
});

/** A document that keeps its listeners and fires events by hand. */
function fakeDoc(): DocumentLike & {
  fire: (type: string, target?: unknown) => void;
  count: (type: string) => number;
} {
  const handlers = new Map<string, Set<(e: Event) => void>>();
  return {
    hidden: false,
    addEventListener: (type, fn) => {
      const set = handlers.get(type) ?? new Set();
      set.add(fn);
      handlers.set(type, set);
    },
    removeEventListener: (type, fn) => void handlers.get(type)?.delete(fn),
    fire(type, target) {
      for (const fn of [...(handlers.get(type) ?? [])]) fn({ target } as unknown as Event);
    },
    count: (type) => handlers.get(type)?.size ?? 0,
  };
}

/** Lets the promises of loading and decoding settle. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const loader = (id: string): Promise<ArrayBuffer> =>
  Promise.resolve(new TextEncoder().encode(id).buffer as ArrayBuffer);

describe('director', () => {
  let ctxs: FakeContext[];
  let audio: Audio;
  let doc: ReturnType<typeof fakeDoc>;
  let deferred: (() => void)[];
  let stop: () => void;

  beforeEach(() => {
    const f = fakeFactory(false);
    ctxs = f.contexts;
    const engine = new AudioEngine(f.factory, () => 0.5);
    audio = {
      engine,
      sfx: new SfxPlayer(engine, () => 0.5),
      music: new MusicPlayer(engine, loader),
    };
    doc = fakeDoc();
    deferred = [];
    useAudioSettings.setState({ ...DEFAULT_AUDIO_SETTINGS });
    useGameStore.setState({ screen: 'menu', session: null, snapshot: null });
    stop = startAudio({ audio, doc, defer: (fn) => deferred.push(fn) });
  });
  afterEach(() => stop());

  it('stays silent and creates no context until the first touch', () => {
    expect(ctxs).toHaveLength(0);
    expect(audio.engine.ready).toBe(false);
    expect(audio.music.playingTrack).toBeNull();
  });

  it('unlocks with each kind of first touch and starts the menu music', async () => {
    for (const type of UNLOCK_EVENTS) expect(doc.count(type)).toBeGreaterThanOrEqual(1);
    doc.fire('pointerup');
    await settle();
    expect(ctxs).toHaveLength(1);
    expect(audio.engine.ready).toBe(true);
    expect(audio.music.playingTrack).toBe('menu');
  });

  it('changes the music with the screen', async () => {
    doc.fire('touchend');
    await settle();
    useGameStore.setState({ screen: 'battle' });
    await settle();
    expect(audio.music.playingTrack).toBe('battle');
    expect(audio.music.loaded.sort()).toEqual(['battle', 'lose', 'win']);
    useGameStore.setState({ screen: 'menu' });
    await settle();
    expect(audio.music.playingTrack).toBe('menu');
    expect(audio.music.loaded).toEqual(['menu']);
  });

  it('pauses with the page and uses the settings', async () => {
    doc.fire('click');
    await Promise.resolve();
    const ctx = ctxs[0] as FakeContext;
    doc.hidden = true;
    doc.fire('visibilitychange');
    expect(audio.engine.ready).toBe(false);
    expect(ctx.suspendCalls).toBe(1);
    doc.hidden = false;
    doc.fire('visibilitychange');
    expect(audio.engine.ready).toBe(true);
    useAudioSettings.getState().setSfxOn(false);
    expect(audio.engine.sfxOn).toBe(false);
    useAudioSettings.getState().setMusicOn(false);
    expect(audio.music.playingTrack).toBeNull();
    useAudioSettings.getState().setSfxVolume(0.4);
    useAudioSettings.getState().setSfxOn(true);
    expect(ctx.gains[1]?.gain.value).toBeCloseTo(0.16);
  });

  it('makes a click sound after buttons, but not after a more specific sound', async () => {
    doc.fire('pointerup');
    await Promise.resolve();
    const ctx = ctxs[0] as FakeContext;
    const button = {
      closest: () => ({ disabled: false, getAttribute: () => null, closest: () => null }),
    };
    doc.fire('click', button);
    expect(deferred).toHaveLength(1);
    const before = ctx.oscillators.length;
    (deferred.pop() as () => void)();
    expect(ctx.oscillators.length).toBeGreaterThan(before);

    ctx.currentTime = 5;
    doc.fire('click', button);
    audio.sfx.play('packShake');
    const afterShake = ctx.oscillators.length;
    (deferred.pop() as () => void)();
    expect(ctx.oscillators.length).toBe(afterShake);
  });

  it('plays the jingles of a running match', async () => {
    doc.fire('pointerup');
    await Promise.resolve();
    const ctx = ctxs[0] as FakeContext;
    const session = {} as GameSession;
    useGameStore.setState({ screen: 'battle', session, snapshot: snap({ turn: 0 }) });
    expect(audio.sfx.stats.played).toBe(1);
    expect(ctx.oscillators.length).toBeGreaterThan(0);
    useGameStore.setState({ snapshot: snap({ phase: 'intro', picksLeft: [0, 0] }) });
    expect(audio.sfx.stats.played).toBe(2);
    await settle();
    expect(audio.music.playingTrack).toBe('battle');
    expect(audio.music.finalLayerOn).toBe(false);
    useGameStore.setState({ snapshot: snap({ phase: 'battle', lives: [3, 1] }) });
    await settle();
    expect(audio.music.finalLayerOn).toBe(true);
    useGameStore.setState({
      snapshot: snap({ phase: 'finished', winner: 0, roundResult: outcome(0, [3, 0]) }),
    });
    expect(audio.music.playingTrack).toBeNull();
    // The orchestra plays the victory, not the synthesizer.
    expect(audio.sfx.stats.played).toBe(2);
    expect((ctx.sources.at(-1)?.buffer as { name: string }).name).toBe('win');
  });

  it('stops listening when stopped', () => {
    stop();
    for (const type of UNLOCK_EVENTS) expect(doc.count(type)).toBe(0);
    expect(doc.count('visibilitychange')).toBe(0);
    stop = startAudio({ audio, doc, defer: (fn) => deferred.push(fn) });
  });
});

describe('without audio support', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('the whole chain stays quiet and never throws', () => {
    const engine = new AudioEngine(() => null);
    const audio: Audio = { engine, sfx: new SfxPlayer(engine), music: new MusicPlayer(engine) };
    const doc = fakeDoc();
    const stop = startAudio({ audio, doc, defer: (fn) => fn() });
    expect(() => doc.fire('pointerup')).not.toThrow();
    expect(() => doc.fire('click', { closest: () => null })).not.toThrow();
    expect(() => useGameStore.setState({ screen: 'battle' })).not.toThrow();
    expect(audio.sfx.play('click')).toBe(false);
    stop();
    useGameStore.setState({ screen: 'menu' });
  });
});
