/**
 * Film strips of the battle effects, /?harness=fx&sheet=all or &sheet=arrow,meteor: one row per
 * effect of `fxScenes.ts`, played on the floor of an arena between the present figures and cut out
 * at fixed times. The clock is stepped by hand, so every run shows the same pictures.
 * Query: arena=1..5, speed=1|2, quality=0..3 (economy mode), zoom=<x>. Reduced motion follows the
 * setting of the browser. `window.__fxSheet` is true when all rows are there.
 */
import type { BattleEvent, BattleState } from '@rumble-realms/engine';
import { Application, Ticker } from 'pixi.js';
import type { GameSession, SessionSnapshot } from '../../game/types.ts';
import { createBattleRenderer } from '../battleRenderer.ts';
import { Effects } from '../effects.ts';
import { computeLayout, fieldToScreen } from '../layout.ts';
import { QUALITY_LEVELS, type QualitySettings } from '../quality.ts';
import { FX_SCENES, fxBattle, type FxScene } from './fxScenes.ts';

const TICK_MS = 50;
const FRAME_MS = 1000 / 60;
const VIEW = { width: 412, height: 915 };
/** Frames before the event, in which the figures pop up. */
const WARM_UP = 60;

export async function mountFxSheet(root: HTMLElement, names: string): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const speed = params.get('speed') === '2' ? 2 : 1;
  const arena = Number.parseInt(params.get('arena') ?? '', 10) || 1;
  const zoom = Number.parseFloat(params.get('zoom') ?? '') || 1;
  const quality = QUALITY_LEVELS[Number.parseInt(params.get('quality') ?? '', 10) || 0];
  const wanted = names.split(',');
  const scenes = FX_SCENES.filter((s) => names === 'all' || wanted.includes(s.name));

  document.body.style.cssText = 'margin:0;overflow:auto;background:#2b2b38;';
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-2000px;top:0;width:${VIEW.width}px;height:${VIEW.height}px`;
  root.appendChild(host);

  // The clock never starts by itself: every frame is stepped by hand.
  const tickers: Ticker[] = [];
  Ticker.prototype.start = function (this: Ticker) {
    tickers.push(this);
  };
  // Only the pictures that are cut out are really drawn: without a graphics chip that is slow.
  let draw = true;
  const render = Application.prototype.render;
  Application.prototype.render = function (this: Application) {
    if (draw) render.call(this);
  };
  if (quality !== undefined) {
    const setQuality = Effects.prototype.setLayout;
    Effects.prototype.setLayout = function (this: Effects, layout) {
      setQuality.call(this, layout);
      this.setQuality(quality as QualitySettings);
    };
  }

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
  let battle: BattleState = fxBattle();
  let run: ((tick: number, events: BattleEvent[]) => void) | null = null;
  let tick = 0;
  let acc = 0;
  const events: BattleEvent[] = [];
  const session = {
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
    get battle() {
      return battle;
    },
    picks: [],
    play: () => undefined,
    setSpeed: () => undefined,
    advance: (dt: number) => {
      events.length = 0;
      acc += dt * speed;
      while (acc >= TICK_MS - 1e-6) {
        acc -= TICK_MS;
        run?.(tick++, events);
        battle.tick++;
      }
      return { events, ticks: 0, alpha: Math.max(0, acc / TICK_MS), fieldReset: false };
    },
  } as unknown as GameSession;

  const renderer = await createBattleRenderer(host, session, () => false, undefined, arena);
  const clockwork = tickers.at(-1);
  if (renderer === null || clockwork === undefined) throw new Error('No renderer');
  clockwork.lastTime = 0;
  let clock = 0;
  const step = (drawn = false): void => {
    clock += FRAME_MS;
    draw = drawn;
    clockwork.update(clock);
  };
  const layout = computeLayout(VIEW.width, VIEW.height);
  const ratio = window.devicePixelRatio || 1;

  const strip = async (scene: FxScene): Promise<void> => {
    battle = fxBattle();
    run = null;
    acc = 0;
    if (scene.intro === true) snapshot.phase = 'draft';
    const start = scene.stage(battle);
    step(true);
    await renderer.artReady();
    for (let i = 0; i < WARM_UP; i++) step(i < 3);
    // The event falls on the next tick; the clock of the scene starts there.
    battle.tick = 200;
    acc = TICK_MS - FRAME_MS * speed;
    tick = 0;
    run = start;
    if (scene.intro === true) snapshot.phase = 'intro';

    const side = Math.round(scene.size * layout.cell * ratio);
    const at = fieldToScreen(layout, 0, scene.x, scene.y, { x: 0, y: 0 });
    const show = Math.round(260 * zoom);
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:4px;margin:0 0 4px;color:#fff;font:600 13px system-ui';
    const canvas = host.querySelector('canvas') as HTMLCanvasElement;
    let now = -FRAME_MS * speed;
    for (const time of scene.times) {
      while (now + 0.5 * FRAME_MS * speed < time) {
        now += FRAME_MS * speed;
        step(now + 0.5 * FRAME_MS * speed >= time);
      }
      const cut = document.createElement('canvas');
      cut.width = cut.height = side;
      cut.style.cssText = `display:block;width:${show}px;height:${show}px`;
      const x = Math.round(at.x * ratio - side / 2);
      const y = Math.round(at.y * ratio - side / 2);
      cut.getContext('2d')?.drawImage(canvas, x, y, side, side, 0, 0, side, side);
      const box = document.createElement('div');
      box.append(cut, `${scene.name} ${time} ms`);
      row.appendChild(box);
    }
    snapshot.phase = 'battle';
    row.id = `fx-${scene.name}`;
    root.appendChild(row);
    // Let the last pictures of the scene run out.
    run = null;
    await new Promise((done) => setTimeout(done, 0));
  };
  // The picture of the arena arrives by itself.
  await new Promise((done) => setTimeout(done, 1500));
  for (const scene of scenes) {
    await strip(scene);
    console.info(`fx sheet: ${scene.name}`);
  }
  (window as unknown as { __fxSheet?: boolean }).__fxSheet = true;
}
