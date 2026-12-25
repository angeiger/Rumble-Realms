/**
 * Harness /?harness=perf: measures the battle renderer in a big battle (all cards, all
 * upgrades). Driven by `scripts/perf-render.mjs` through `window.__perf`.
 *
 * Frames are stepped by hand with a fixed 1/60 s, so every run shows exactly the same
 * pictures. The parts of a frame are timed by wrapping the methods of the renderer from the
 * outside; nothing of this is in the shipped code. The VM has no GPU: with `gl=0` draw calls
 * are counted but not executed, so that the times are pure JavaScript.
 *
 * Query: units=<n> (180), seed=<n> (1), arena=1..5, gl=0|1 (1), audio=1, speed=1|2,
 * champion=1 (the first ground and air unit of each side look like elite champions).
 */
import { stepTick, type BattleEvent } from '@rumble-realms/engine';
import { Application, Ticker, type Container } from 'pixi.js';
import { getAudio } from '../../audio/instance.ts';
import type { GameSession, SessionSnapshot } from '../../game/types.ts';
import { createBattleRenderer } from '../battleRenderer.ts';
import { Effects } from '../effects.ts';
import { UnitViews } from '../unitViews.ts';
import { createPerfBattle, describeBattle } from './perfBattle.ts';

const TICK_MS = 50;

/** Small random generator with a seed: every measurement sees the same battle. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FRAME_MS = 1000 / 60;

/** Times of one frame in ms; `other` is the event handling and the rest of the tick. */
export interface PerfFrame {
  sim: number;
  views: number;
  effects: number;
  render: number;
  other: number;
  total: number;
  drawCalls: number;
  textures: number;
  units: number;
}

export interface PerfResult {
  description: string;
  frames: PerfFrame[];
  /** Containers in the scene, and how many of them were visible, at the end. */
  displayObjects: number;
  visibleObjects: number;
  /** JS heap allocated per frame in KB (sum of all increases), and collections seen. */
  allocKbPerFrame: number;
  collections: number;
  heapMb: number;
  /** Time to set up the renderer and draw the first frame, in ms. */
  setupMs: number;
}

interface PerfApi {
  ready: boolean;
  run(frames: number, skip?: number): Promise<PerfResult>;
  /** Advances to battle tick `tick` and returns the canvas as a data URL. */
  shot(tick: number): Promise<string>;
}

function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Counts draw calls and distinct textures. Draws to the screen are only executed while `draw`
 * is set; draws into textures always.
 */
function watchGl(): { calls: number; textures: Set<unknown>; draw: boolean } {
  const counter = { calls: 0, textures: new Set<unknown>(), draw: true };
  let screen = true;
  const proto = WebGL2RenderingContext.prototype as unknown as Record<
    string,
    (...args: unknown[]) => unknown
  >;
  for (const name of [
    'drawElements',
    'drawArrays',
    'drawElementsInstanced',
    'drawArraysInstanced',
  ]) {
    const original = proto[name] as (...args: unknown[]) => unknown;
    proto[name] = function (this: unknown, ...args: unknown[]) {
      counter.calls++;
      return counter.draw || !screen ? original.apply(this, args) : undefined;
    };
  }
  const bind = proto['bindTexture'] as (...args: unknown[]) => unknown;
  proto['bindTexture'] = function (this: unknown, ...args: unknown[]) {
    if (args[1] !== null) counter.textures.add(args[1]);
    return bind.apply(this, args);
  };
  const bindFramebuffer = proto['bindFramebuffer'] as (...args: unknown[]) => unknown;
  proto['bindFramebuffer'] = function (this: unknown, ...args: unknown[]) {
    if (args[0] !== WebGL2RenderingContext.READ_FRAMEBUFFER) screen = args[1] === null;
    return bindFramebuffer.apply(this, args);
  };
  return counter;
}

function countObjects(root: Container): { all: number; visible: number } {
  let all = 0;
  let visible = 0;
  const walk = (c: Container, shown: boolean): void => {
    const on = shown && c.visible;
    all++;
    if (on) visible++;
    for (const child of c.children) walk(child, on);
  };
  walk(root, true);
  return { all, visible };
}

export async function mountPerfHarness(root: HTMLElement): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const int = (name: string, fallback: number): number =>
    Number.parseInt(params.get(name) ?? '', 10) || fallback;
  const gl = watchGl();
  gl.draw = params.get('gl') !== '0';
  const speed = int('speed', 1) === 2 ? 2 : 1;
  // The fuse sparks use Math.random: the same numbers in every run.
  Math.random = mulberry32(4711);

  document.body.style.margin = '0';
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0';
  root.appendChild(host);

  const time = { sim: 0, views: 0, effects: 0, render: 0 };
  let app: Application | null = null;
  const wrap = (proto: object, name: string, key: keyof typeof time): void => {
    const target = proto as Record<string, (...args: unknown[]) => unknown>;
    const original = target[name] as (...args: unknown[]) => unknown;
    target[name] = function (this: unknown, ...args: unknown[]) {
      if (key === 'render') app = this as Application;
      const t0 = performance.now();
      const result = original.apply(this, args);
      time[key] += performance.now() - t0;
      return result;
    };
  };
  wrap(UnitViews.prototype, 'update', 'views');
  wrap(Effects.prototype, 'update', 'effects');
  wrap(Application.prototype, 'render', 'render');

  // The clock never starts by itself: every frame is stepped by hand.
  const tickers: Ticker[] = [];
  Ticker.prototype.start = function (this: Ticker) {
    tickers.push(this);
  };

  const battle = createPerfBattle(int('units', 180), int('seed', 1));
  if (params.get('champion') === '1') {
    const seen = new Set<string>();
    for (const u of battle.units) {
      const key = `${u.owner}:${u.layer}`;
      if (!seen.has(key)) u.champion = true;
      seen.add(key);
    }
  }
  const description = describeBattle(battle);
  const snapshot: SessionSnapshot = {
    phase: 'battle',
    round: 1,
    me: 0,
    players: [
      { name: 'Me', isBot: false, deck: [], levels: {}, upgrades: {} },
      { name: 'Bot', isBot: true, deck: [], levels: {}, upgrades: {} },
    ],
    lives: [3, 3],
    turn: null,
    picksLeft: [0, 0],
    offer: null,
    lastPick: null,
    roundResult: null,
    winner: null,
    speed,
    activeUpgrades: [{}, {}],
    drums: [0, 0],
  };
  const events: BattleEvent[] = [];
  const info = { events, ticks: 0, alpha: 0, fieldReset: false };
  let acc = 0;
  const session: GameSession = {
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
    battle,
    picks: [],
    play: () => undefined,
    setSpeed: () => undefined,
    advance: (dt) => {
      const t0 = performance.now();
      events.length = 0;
      acc += dt * speed;
      info.ticks = 0;
      while (acc >= TICK_MS - 1e-6) {
        acc -= TICK_MS;
        stepTick(battle, events);
        info.ticks++;
      }
      info.alpha = Math.max(0, acc / TICK_MS);
      time.sim += performance.now() - t0;
      return info;
    },
  };

  if (params.get('audio') === '1') {
    const audio = getAudio();
    audio.engine.setVolumes(1, true, 1, true);
    audio.engine.unlock();
    audio.music.setTrack('battle');
  }
  const setupStart = performance.now();
  const renderer = await createBattleRenderer(
    host,
    session,
    () => false,
    undefined,
    int('arena', 1),
  );
  if (renderer === null) throw new Error('No renderer');
  // Pixi starts a ticker of its own first; the last one belongs to the application.
  const clockwork = tickers.at(-1);
  if (clockwork === undefined) throw new Error('No ticker');
  clockwork.lastTime = 0;
  let clock = 0;

  const step = (): PerfFrame => {
    time.sim = time.views = time.effects = time.render = 0;
    gl.calls = 0;
    gl.textures.clear();
    clock += FRAME_MS;
    const t0 = performance.now();
    clockwork.update(clock);
    const total = performance.now() - t0;
    const { sim, views, effects, render } = time;
    return {
      sim,
      views,
      effects,
      render,
      total,
      other: total - sim - views - effects - render,
      drawCalls: gl.calls,
      textures: gl.textures.size,
      units: battle.units.length,
    };
  };

  // The first frame renders everything once and hands us the application.
  step();
  // The decks of this battle are unknown: the first frame asks for the figures it needs.
  await renderer.artReady();
  step();
  const setupMs = performance.now() - setupStart;
  if (app === null) throw new Error('No application');
  const pixi = app as Application;

  const heap = (): number =>
    (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;

  const api: PerfApi = {
    ready: true,
    async run(frames, skip = 0) {
      const out: PerfFrame[] = [];
      for (let i = 0; i < skip; i++) {
        step();
        if (i % 4 === 0) await pause();
      }
      let allocated = 0;
      let collections = 0;
      for (let i = 0; i < frames; i++) {
        const before = heap();
        out.push(step());
        const after = heap();
        if (after > before) allocated += after - before;
        else if (after < before) collections++;
        await pause();
      }
      const objects = countObjects(pixi.stage);
      return {
        description,
        frames: out,
        displayObjects: objects.all,
        visibleObjects: objects.visible,
        allocKbPerFrame: allocated / 1024 / Math.max(1, frames),
        collections,
        heapMb: heap() / 1048576,
        setupMs,
      };
    },
    async shot(tick) {
      gl.draw = false;
      while (battle.tick < tick && battle.result === null) {
        step();
        await pause();
      }
      gl.draw = true;
      pixi.render();
      return pixi.canvas.toDataURL('image/png');
    },
  };
  (window as unknown as { __perf: PerfApi }).__perf = api;
  console.info(description);
}
