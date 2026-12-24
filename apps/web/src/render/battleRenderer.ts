/**
 * The battle scene: owns the Pixi application, builds the layers, drives the session
 * clock once per frame and turns battle state and events into pictures.
 * The battle state is only read (SPEC 6.4).
 */
import { playBattleEvent } from '../audio/instance.ts';
import { DESTROY_RENDERER } from './destroy.ts';
import {
  CARDS,
  unitById,
  type BattleEvent,
  type BattleState,
  type PlayerIndex,
} from '@rumble-realms/engine';
import { Application, Container, ParticleContainer, type IParticle } from 'pixi.js';
import type { GameSession, SessionPhase } from '../game/types.ts';
import { Ambient } from './ambient.ts';
import { arenaTheme } from './arenaThemes.ts';
import { fetchSheet, matchSheets, releaseSheets } from './artLoader.ts';
import { plateOf } from './artManifest.ts';
import { SpriteAtlas, createBattleShader, type AtlasTexture } from './atlas.ts';
import { Backdrop } from './bakedBackdrop.ts';
import { Effects } from './effects.ts';
import {
  NO_EDGE_INSETS,
  computeLayout,
  fieldToScreen,
  type EdgeInsets,
  type FieldLayout,
  type Point,
} from './layout.ts';
import { NUMBER_FONT, measureNumberFont } from './numberFont.ts';
import { Group, QuadList, type Quad } from './quads.ts';
import { QUALITY_LEVELS, QualityGovernor, type QualitySettings } from './quality.ts';
import { summonStyle } from './unitLook.ts';
import { UnitViews } from './unitViews.ts';

export interface BattleRendererStats {
  frames: number;
  /** Sum of the time spent in the per-frame update (without the GPU), in ms. */
  updateMs: number;
  maxUpdateMs: number;
  units: number;
  /** Level of the economy mode; 0 is full quality. */
  quality: number;
}

export interface BattleRenderer {
  readonly stats: BattleRendererStats;
  /** Space at the top and bottom edge of the canvas that stays free of the field. */
  setEdgeInsets(insets: EdgeInsets): void;
  /** Switches the backdrop to the one of `arena` (1 to 5). */
  setArena(arena: number): void;
  /** Resolves when the pictures of the figures asked for so far are in use. */
  artReady(): Promise<void>;
  destroy(): void;
}

/** Quads created in advance; a battle with 180 units needs about 1000. */
const QUAD_RESERVE = 1500;

/** Device pixels per CSS pixel, but not more than `max`. */
function screenResolution(max: number): number {
  return Math.min(window.devicePixelRatio || 1, max);
}

/**
 * Creates the renderer inside `host`. Resolves to null if `isCancelled()` turned true while
 * the asynchronous setup was running (React StrictMode mounts, unmounts and mounts again);
 * everything created so far is then released again.
 */
export async function createBattleRenderer(
  host: HTMLElement,
  session: GameSession,
  isCancelled: () => boolean,
  edge: EdgeInsets = NO_EDGE_INSETS,
  arena = 1,
): Promise<BattleRenderer | null> {
  // The pictures of the figures can come in while the graphics are set up.
  const { players, me } = session.getSnapshot();
  for (const key of matchSheets(players, me)) void fetchSheet(key);
  const plate = plateOf(arenaTheme(arena).kind);
  const app = new Application();
  const width = Math.max(1, host.clientWidth);
  const height = Math.max(1, host.clientHeight);
  try {
    await app.init({
      width,
      height,
      resolution: screenResolution((QUALITY_LEVELS[0] as QualitySettings).maxResolution),
      autoDensity: true,
      // Everything on screen comes from smooth textures, so multisampling would only cost time.
      antialias: false,
      background: plate === null ? arenaTheme(arena).canvas : plate.canvas,
    });
  } catch (error) {
    if (isCancelled()) return null;
    throw error;
  }
  if (isCancelled()) {
    app.destroy(DESTROY_RENDERER, { children: true });
    return null;
  }
  try {
    await document.fonts.load(`36px "${NUMBER_FONT}"`);
  } catch {
    // The numbers fall back to a system font.
  }
  if (isCancelled()) {
    app.destroy(DESTROY_RENDERER, { children: true });
    return null;
  }
  return new Scene(app, host, session, edge, arena);
}

class Scene implements BattleRenderer {
  readonly stats: BattleRendererStats = {
    frames: 0,
    updateMs: 0,
    maxUpdateMs: 0,
    units: 0,
    quality: 0,
  };

  /** What Pixi draws: the backdrop picture and, in one go, all quads of the battle. */
  private readonly world = new Container();
  private readonly backdrop: Backdrop;
  private readonly particles: ParticleContainer<Quad<AtlasTexture> & IParticle>;
  /** Everything that moves; flattened into `list` once per frame. */
  private readonly scene = new Group();
  private readonly list = new QuadList<AtlasTexture>();
  private readonly atlas: SpriteAtlas;
  private readonly views: UnitViews;
  private readonly effects: Effects;
  private readonly ambient: Ambient;
  private readonly observer: ResizeObserver;
  private layout: FieldLayout;
  private edge: EdgeInsets;
  private arena: number;
  private me: PlayerIndex;
  private battle: BattleState;
  private now = 0;
  private readonly governor = new QualityGovernor();
  /** Resolution the atlas and the backdrop were drawn for. */
  private bakedResolution = 0;
  private phase: SessionPhase;
  private readonly reducedMotion: boolean;
  private destroyed = false;
  private readonly a: Point = { x: 0, y: 0 };
  private readonly b: Point = { x: 0, y: 0 };

  private readonly app: Application;
  private readonly host: HTMLElement;
  private readonly session: GameSession;

  constructor(
    app: Application,
    host: HTMLElement,
    session: GameSession,
    edge: EdgeInsets,
    arena: number,
  ) {
    this.edge = edge;
    this.arena = arena;
    this.app = app;
    this.host = host;
    this.session = session;
    const life = new Group();
    const zones = new Group();
    const floor = new Group();
    const units = new Group();
    const fx = new Group();
    const numbers = new Group();
    this.scene.addChild(life, zones, floor, units, fx, numbers);

    const font = measureNumberFont();
    this.atlas = new SpriteAtlas(app.renderer, font);
    this.effects = new Effects({ zones, fx, numbers }, this.atlas, font);
    this.views = new UnitViews({ floor, units }, this.atlas, this.effects);
    this.ambient = new Ambient(life, this.atlas.fx);

    const shader = createBattleShader(app.renderer);
    // Pixi's type asks for whole textures, but its particles only read what `AtlasTexture` has.
    this.particles = new ParticleContainer<Quad<AtlasTexture> & IParticle>({
      texture: this.atlas.sheet,
      ...(shader === null ? {} : { shader }),
      dynamicProperties: { vertex: true, position: true, rotation: true, uvs: true, color: true },
    });
    this.list.reserve(QUAD_RESERVE, this.atlas.fx.dot);
    this.particles.particleChildren = this.list.quads as (Quad<AtlasTexture> & IParticle)[];
    this.backdrop = new Backdrop(app.renderer);
    this.world.addChild(this.backdrop.sprite, this.particles);
    this.world.interactiveChildren = false;
    app.stage.interactiveChildren = false;
    app.stage.addChild(this.world);

    this.me = session.getSnapshot().me;
    this.phase = session.getSnapshot().phase;
    this.reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.views.calm = this.reducedMotion;
    this.effects.calm = this.reducedMotion;
    this.ambient.calm = this.reducedMotion;
    this.views.drafting = this.phase === 'draft';
    this.battle = session.battle;
    this.layout = computeLayout(app.screen.width, app.screen.height, this.edge);
    this.relayout();
    this.wantSheets();

    const canvas = app.canvas;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    host.appendChild(canvas);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    app.ticker.add(this.tick);
    // Pictures drawn on the graphics chip are gone after a lost context (app in the background).
    // Pixi has repaired itself by then, as it listens first.
    canvas.addEventListener('webglcontextrestored', this.redrawTextures);

    if (import.meta.env.DEV) {
      (window as unknown as { __rrStats?: BattleRendererStats }).__rrStats = this.stats;
    }
  }

  // ---- layout -------------------------------------------------------------------------

  private resize(): void {
    if (this.destroyed) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    if (w === this.app.screen.width && h === this.app.screen.height) return;
    this.app.renderer.resize(w, h);
    this.relayout();
  }

  setEdgeInsets(insets: EdgeInsets): void {
    if (this.destroyed) return;
    if (insets.top === this.edge.top && insets.bottom === this.edge.bottom) return;
    this.edge = insets;
    this.relayout();
  }

  setArena(arena: number): void {
    if (this.destroyed || arena === this.arena) return;
    this.arena = arena;
    this.redrawBackdrop();
  }

  private readonly redrawTextures = (): void => {
    if (this.destroyed) return;
    this.atlas.rebuild();
    this.redrawBackdrop();
  };

  /** Economy mode went up or down a level. */
  private applyQuality(): void {
    const quality = this.governor.settings;
    this.stats.quality = this.governor.level;
    this.effects.setQuality(quality);
    this.ambient.setShare(quality.particles);
    this.views.shadows = quality.shadows;
    const { renderer, screen } = this.app;
    const resolution = screenResolution(quality.maxResolution);
    if (resolution === renderer.resolution) return;
    renderer.resize(screen.width, screen.height, resolution);
    // Going down, the finer pictures simply stay.
    if (resolution > this.bakedResolution) this.relayout();
  }

  private redrawBackdrop(): void {
    this.backdrop.show(this.layout, this.me, this.arena);
    this.ambient.show(plateOf(arenaTheme(this.arena).kind));
  }

  private relayout(): void {
    this.layout = computeLayout(this.app.screen.width, this.app.screen.height, this.edge);
    this.views.setLayout(this.layout);
    this.effects.setLayout(this.layout);
    const resolution = this.app.renderer.resolution;
    this.bakedResolution = resolution;
    this.atlas.setScale(
      UnitViews.pixelsPerUnit(this.layout.cell) * resolution,
      Effects.numberScale(this.layout.cell) * resolution,
      UnitViews.pixelsPerSheetPixel(this.layout.cell) * resolution,
    );
    this.redrawBackdrop();
  }

  /** Fetches the pictures of all figures both players can have in this match. */
  private wantSheets(): void {
    const { players, me } = this.session.getSnapshot();
    this.atlas.want(matchSheets(players, me));
  }

  artReady(): Promise<void> {
    return this.atlas.settled;
  }

  private resetField(): void {
    this.views.clear();
    this.effects.clear();
  }

  // ---- per frame ----------------------------------------------------------------------

  private readonly tick = (ticker: { deltaMS: number; elapsedMS: number }): void => {
    if (this.destroyed) return;
    if (this.governor.frame(ticker.elapsedMS)) this.applyQuality();
    this.atlas.sweep();
    const t0 = performance.now();
    const dt = ticker.deltaMS;
    const frame = this.session.advance(dt);
    // A snapshot change inside `advance` can make React unmount the canvas synchronously.
    if (this.destroyed) return;
    this.now += dt;

    const snapshot = this.session.getSnapshot();
    if (snapshot.phase !== this.phase) {
      // Smoke over the middle of the field while the session is in its `intro` phase (D-045).
      if (snapshot.phase === 'intro') this.effects.introSmoke(this.reducedMotion);
      this.phase = snapshot.phase;
    }
    const me = snapshot.me;
    if (me !== this.me) {
      this.me = me;
      this.resetField();
      this.relayout();
      this.wantSheets();
    }
    const battle = this.session.battle;
    if (frame.fieldReset || battle !== this.battle) {
      this.battle = battle;
      this.resetField();
    }

    const events = frame.events;
    for (let i = 0; i < events.length; i++) {
      const e = events[i] as BattleEvent;
      playBattleEvent(e, e.type === 'shot' ? this.views.get(e.unit)?.card : undefined);
      this.handleEvent(e, battle);
    }

    this.views.drafting = this.phase === 'draft';
    this.views.update(battle, this.me, this.layout, frame.alpha, dt, this.now);
    this.effects.update(battle, this.views, frame.alpha, dt, this.now);
    this.ambient.update(this.layout, this.now);
    if (!this.reducedMotion) this.world.position.set(this.effects.shakeX, this.effects.shakeY);
    this.list.flatten(this.scene);

    const ms = performance.now() - t0;
    const s = this.stats;
    s.frames++;
    s.updateMs += ms;
    if (ms > s.maxUpdateMs) s.maxUpdateMs = ms;
    s.units = this.views.count;
  };

  private handleEvent(e: BattleEvent, battle: BattleState): void {
    const cell = this.layout.cell;
    switch (e.type) {
      case 'attack':
        this.views.attack(e.unit, e.target);
        this.strike(e.unit, e.target);
        break;
      case 'shot': {
        this.views.attack(e.unit, e.target);
        const shooter = this.views.get(e.unit);
        if (shooter === undefined) break;
        const projectiles = battle.projectiles;
        for (let i = 0; i < projectiles.length; i++) {
          const p = projectiles[i];
          if (p === undefined || p.id !== e.id) continue;
          const target = this.views.get(e.target);
          this.views.muzzle(e.unit, this.a);
          this.effects.shot(
            e.id,
            shooter.card,
            this.a.x,
            this.a.y,
            e.target,
            p.launchTick,
            e.impactTick,
            target?.sx ?? shooter.sx,
            target?.sy ?? shooter.sy,
          );
          break;
        }
        break;
      }
      case 'damage':
        this.views.damage(e.unit, e.amount, this.now);
        break;
      case 'heal': {
        this.views.attack(e.unit, e.target);
        const healer = this.views.get(e.unit);
        const target = this.views.get(e.target);
        if (healer === undefined || target === undefined) break;
        this.views.muzzle(e.unit, this.a);
        this.effects.healBeam(this.a.x, this.a.y, target.sx, target.sy - target.lift - cell * 0.5);
        this.effects.number(target.sx, target.sy - target.topPx - target.lift, e.amount, 'heal');
        break;
      }
      case 'death': {
        const v = this.views.get(e.unit);
        if (v !== undefined) this.effects.dust(v.sx, v.sy);
        break;
      }
      case 'explosion': {
        fieldToScreen(this.layout, this.me, e.x, e.y, this.a);
        this.effects.explosion(this.a.x, this.a.y, (e.radius / 1000) * cell);
        break;
      }
      case 'jump': {
        fieldToScreen(this.layout, this.me, e.fromX, e.fromY, this.a);
        fieldToScreen(this.layout, this.me, e.x, e.y, this.b);
        this.effects.jumpSmoke(this.a.x, this.a.y, this.b.x, this.b.y);
        this.views.appear(e.unit);
        break;
      }
      case 'zone': {
        fieldToScreen(this.layout, this.me, e.x, e.y, this.a);
        this.effects.zone(e.id, e.kind, this.a.x, this.a.y, (e.radius / 1000) * cell, e.endTick);
        break;
      }
      case 'lob': {
        fieldToScreen(this.layout, this.me, e.x, e.y, this.a);
        const shooter = this.views.get(e.unit);
        let radius = 1500;
        let sx = this.a.x;
        let sy = this.a.y;
        if (shooter !== undefined) {
          const attack = CARDS[shooter.card].attack;
          if (attack.kind === 'artillery') radius = attack.radius;
          this.views.attackAt(e.unit, this.a.x, this.a.y);
          this.views.muzzle(e.unit, this.b);
          sx = this.b.x;
          sy = this.b.y;
        }
        const flight = shooter !== undefined ? this.flightTicks(shooter.card) : 30;
        this.effects.lob(
          e.id,
          sx,
          sy,
          this.a.x,
          this.a.y,
          this.launchTickOf(battle, e.id, e.impactTick - flight),
          e.impactTick,
          (radius / 1000) * cell,
        );
        break;
      }
      case 'impact': {
        fieldToScreen(this.layout, this.me, e.x, e.y, this.a);
        this.effects.impact(e.kind, this.a.x, this.a.y, (e.radius / 1000) * cell);
        break;
      }
      case 'breath': {
        fieldToScreen(this.layout, this.me, e.x, e.y, this.a);
        fieldToScreen(this.layout, this.me, e.tx, e.ty, this.b);
        this.views.attackAt(e.unit, this.b.x, this.b.y);
        const whelp = this.views.get(e.unit);
        const { x, y } = this.a;
        this.a.y -= (whelp?.lift ?? 0) + cell * 0.45;
        if (whelp?.sheet != null) this.views.muzzle(e.unit, this.a);
        this.effects.breath(this.a.x, this.a.y, this.b.x, this.b.y, x, y, e.range * cell);
        break;
      }
      case 'summon': {
        fieldToScreen(this.layout, this.me, e.x, e.y, this.a);
        const unit = unitById(battle, e.unit);
        // Healers only "summon" by reviving; a revived mini golem is still drawn as one.
        const revived = unitById(battle, e.summoner)?.card === 'healer';
        const style = summonStyle(
          e.card,
          revived ? 'revived' : (unit?.variant ?? 'normal'),
          unit?.ghost ?? false,
        );
        this.effects.summon(style, this.a.x, this.a.y);
        break;
      }
    }
  }

  /** The trace of a blow and the star where it hits. */
  private strike(unit: number, target: number): void {
    const from = this.views.get(unit);
    const to = this.views.get(target);
    if (from === undefined || to === undefined || !this.views.muzzle(unit, this.a)) return;
    const body = this.layout.cell * 0.45;
    this.effects.strike(
      from.figure,
      from.size,
      from.sx,
      from.sy - from.lift - body,
      this.a.x,
      this.a.y,
      to.sx,
      to.sy - to.lift - body,
    );
  }

  /** Flight time of an artillery shell of `card`, in ticks. */
  private flightTicks(card: keyof typeof CARDS): number {
    const attack = CARDS[card].attack;
    return attack.kind === 'artillery' ? attack.flightTicks : 30;
  }

  /** Launch tick of the projectile `id` while it is in flight, else `fallback`. */
  private launchTickOf(battle: BattleState, id: number, fallback: number): number {
    const projectiles = battle.projectiles;
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (p !== undefined && p.id === id) return p.launchTick;
    }
    return fallback;
  }

  // ---- cleanup ------------------------------------------------------------------------

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.observer.disconnect();
    this.app.ticker.remove(this.tick);
    this.app.canvas.removeEventListener('webglcontextrestored', this.redrawTextures);
    this.views.destroy();
    this.effects.destroy();
    this.app.destroy(DESTROY_RENDERER, { children: true });
    this.backdrop.destroy();
    this.atlas.destroy();
    releaseSheets();
  }
}
