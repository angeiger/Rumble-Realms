/**
 * Effects: particles, projectiles, floating numbers, lingering zones and screen shake
 * (docs/GRAFIK.md 8). Everything comes from pools with fixed upper bounds; nothing is allocated
 * per frame. Whatever shows an area ends exactly at the radius of the engine, seen from above.
 */
import type { BattleState, CardId, ImpactKind, ZoneKind } from '@rumble-realms/engine';
import { INTRO_MS } from '../game/config.ts';
import type { SpriteAtlas } from './atlas.ts';
import { CONE_EDGE, EDGE, type FrameName } from './effectArt.ts';
import {
  BLAST_HASTE,
  BLAST_MS,
  HASTE,
  easeOut,
  effectPace,
  fadeAt,
  flightProgress,
  frameAt,
  numberSize,
  shotStyle,
  slashSize,
  type ShotStyle,
} from './effectMotion.ts';
import type { FigureId } from './figures.ts';
import type { FieldLayout } from './layout.ts';
import { PALETTE } from './palette.ts';
import { clamp } from './motion.ts';
import { layoutNumber, type NumberFont } from './numberFont.ts';
import { QUALITY_LEVELS, type QualitySettings } from './quality.ts';
import { Group, Sprite, type QuadTexture } from './quads.ts';
import { framesOf, type EffectTextures } from './textures.ts';
import {
  BREATH_HALF_ANGLE,
  METEOR_FALL_MS,
  coneSample,
  impactShake,
  lobArcHeight,
  lobPoint,
  meteorPoint,
  zoneLook,
  type SummonStyle,
} from './unitLook.ts';
import type { NumberKind, NumberSink, UnitViews } from './unitViews.ts';

const MAX_PARTICLES = QUALITY_LEVELS[0]?.maxParticles ?? 450;
/** Marks on the ground below the units: shock waves, cracks, runes, dust at the feet. */
const MAX_MARKS = 96;
/** Numbers younger than this count as "at the same time" when fanning out. */
const FAN_WINDOW_MS = 250;
const MAX_PROJECTILES = 96;
const MAX_METEORS = 6;
const MAX_NUMBERS = QUALITY_LEVELS[0]?.maxNumbers ?? 48;
const MAX_ZONES = 24;
const NUMBER_MS = 800;
const SHAKE_DECAY_MS = 130;
/** Share of the flying particles that is left with reduced motion. */
const CALM_PARTICLES = 0.5;
const TAU = Math.PI * 2;
/** Turn from one random-looking value to the next; spreads them evenly. */
const GOLDEN = 0.618033988749895;

const DUST = 0xe6d8b2;
const EARTH = 0xb08a5c;
const SMOKE = 0xc9c3d2;
const SHADOW_SMOKE = 0x7a5ea8;
const ACID = 0xa9c93a;
const FROST = 0xbdeeff;

export interface EffectLayers {
  /** Below rings and units: zones and marks on the ground. */
  zones: Group;
  /** Above the units: particles and projectiles. */
  fx: Group;
  /** Topmost: floating numbers. */
  numbers: Group;
}

/** Layout of `Particle.live`. */
const LIFE = 0;
const PX = 1;
const PY = 2;
const VX = 3;
const VY = 4;
const ROT = 5;

class Particle {
  readonly sprite = new Sprite();
  active = false;
  /**
   * What changes in every frame. In plain fields each new fraction would be a new number object
   * on the heap, some hundred per frame.
   */
  readonly live = new Float64Array(6);
  maxLife = 1;
  /** Added to vy per second (px/s^2). */
  gravity = 0;
  /** Slows down, per second (0 = not at all). */
  friction = 0;
  w0 = 1;
  w1 = 1;
  h0 = 1;
  h1 = 1;
  /** Share of the life in which the size goes from the first to the second value. */
  grow = 1;
  a0 = 1;
  /** Share of the life with full opacity. */
  hold = 0;
  /** Size at the end compared with the full one; it shrinks in the second half of the life. */
  shrink = 1;
  spin = 0;
  /** Pictures of an animation, played once over the life; null = one picture. */
  frames: readonly QuadTexture[] | null = null;
  haste = HASTE;

  set life(value: number) {
    this.live[LIFE] = value;
  }
  set x(value: number) {
    this.live[PX] = value;
  }
  set y(value: number) {
    this.live[PY] = value;
  }
  set vx(value: number) {
    this.live[VX] = value;
  }
  set vy(value: number) {
    this.live[VY] = value;
  }
  set rot(value: number) {
    this.live[ROT] = value;
  }
}

/** A pool of particles in one layer. */
class Pool {
  readonly items: Particle[] = [];
  active = 0;
  /** No free one before this index, no active one from `end` on. */
  private from = 0;
  private end = 0;

  constructor(size: number, layer: Group) {
    for (let i = 0; i < size; i++) {
      const p = new Particle();
      p.sprite.anchor.set(0.5);
      p.sprite.visible = false;
      this.items.push(p);
      layer.addChild(p.sprite);
    }
  }

  take(): Particle | null {
    const { items } = this;
    for (let i = this.from; i < items.length; i++) {
      const p = items[i] as Particle;
      if (p.active) continue;
      p.active = true;
      p.sprite.visible = true;
      this.active++;
      this.from = i + 1;
      if (i >= this.end) this.end = i + 1;
      return p;
    }
    this.from = items.length;
    return null;
  }

  clear(): void {
    for (const p of this.items) {
      p.active = false;
      p.sprite.visible = false;
    }
    this.active = 0;
    this.from = 0;
    this.end = 0;
  }

  update(dt: number): void {
    if (this.active === 0) return;
    const sec = dt / 1000;
    let last = 0;
    for (let i = 0; i < this.end; i++) {
      const p = this.items[i] as Particle;
      if (!p.active) continue;
      const n = p.live;
      const life = (n[LIFE] as number) + dt;
      n[LIFE] = life;
      const s = p.sprite;
      if (life >= p.maxLife) {
        p.active = false;
        s.visible = false;
        this.active--;
        if (i < this.from) this.from = i;
        continue;
      }
      last = i + 1;
      // A negative life is a delay; until then it is invisible, as it was placed.
      if (life < 0) continue;
      const t = life / p.maxLife;
      const damp = p.friction === 0 ? 1 : 1 / (1 + p.friction * sec);
      const vx = (n[VX] as number) * damp;
      const vy = (n[VY] as number) * damp + p.gravity * sec;
      const x = (n[PX] as number) + vx * sec;
      const y = (n[PY] as number) + vy * sec;
      const rot = (n[ROT] as number) + p.spin * sec;
      n[VX] = vx;
      n[VY] = vy;
      n[PX] = x;
      n[PY] = y;
      n[ROT] = rot;
      const { frames } = p;
      if (frames !== null) s.texture = frames[frameAt(t, frames.length, p.haste)] as QuadTexture;
      const e = easeOut(t / p.grow);
      const k = p.shrink === 1 || t < 0.5 ? 1 : 1 - (1 - p.shrink) * (t * 2 - 1) * (t * 2 - 1);
      const { orig } = s.texture as QuadTexture;
      const scaleX = ((p.w0 + (p.w1 - p.w0) * e) * k) / orig.width;
      const scaleY = ((p.h0 + (p.h1 - p.h0) * e) * k) / orig.height;
      const alpha = p.a0 * fadeAt(t, p.hold);
      // Much of it stands still most of the time: write only what is new.
      const { position, scale } = s;
      if (position.x !== x) position.x = x;
      if (position.y !== y) position.y = y;
      if (scale.x !== scaleX) scale.x = scaleX;
      if (scale.y !== scaleY) scale.y = scaleY;
      if (s.rotation !== rot) s.rotation = rot;
      if (s.alpha !== alpha) s.alpha = alpha;
    }
    this.end = last;
  }
}

class ProjectileView {
  readonly sprite = new Sprite();
  /** Streak or flame behind it. */
  readonly tail = new Sprite();
  active = false;
  id = 0;
  targetId = 0;
  style: ShotStyle = 'arrow';
  launchTick = 0;
  impactTick = 1;
  x0 = 0;
  y0 = 0;
  /** Last known end point, in case the target view is gone. */
  x1 = 0;
  y1 = 0;
  /** Way in pixels at which the last puff of the trail was left behind. */
  trailed = 0;
  /** Lobbed shell: flies a parabola to a fixed ground point and shows a target mark there. */
  lob = false;
  arc = 0;
  /** Radius of the blast in pixels, for the target mark. */
  markRadius = 0;
  /** Shadow of the shell on the ground, and the mark where it lands (lobbed shells only). */
  readonly shade = new Sprite();
  readonly mark = new Sprite();
}

class MeteorView {
  readonly tail = new Sprite();
  readonly rock = new Sprite();
  readonly shade = new Sprite();
  readonly mark = new Sprite();
  active = false;
  life = 0;
  x = 0;
  y = 0;
  radius = 0;

  show(visible: boolean): void {
    this.active = visible;
    this.tail.visible = visible;
    this.rock.visible = visible;
    this.shade.visible = visible;
    this.mark.visible = visible;
  }
}

class NumberView {
  active = false;
  life = 0;
  x = 0;
  y = 0;
  size = 1;
  /** One sprite per character, created when first needed. */
  readonly text = new Group();
  readonly glyphs: Sprite[] = [];
}

class ZoneView {
  readonly sprite = new Sprite();
  active = false;
  id = 0;
  endTick = 0;
  x = 0;
  y = 0;
  radius = 0;
  phase = 0;
  age = 0;
  speckMs = 0;
  kind: ZoneKind = 'spores';
}

const NUMBER_COLORS: Record<NumberKind, number> = {
  hitEnemy: 0xffe36a,
  hitOwn: 0xff7a6a,
  heal: 0x66f59a,
};

export class Effects implements NumberSink {
  private readonly air: Pool;
  private readonly ground: Pool;
  /** Takes the settings of particles that are not wanted or do not fit any more. */
  private readonly nobody = new Particle();
  private readonly projectiles: ProjectileView[] = [];
  private readonly numbers: NumberView[] = [];
  private readonly zones: ZoneView[] = [];
  private readonly meteors: MeteorView[] = [];
  private readonly scratch = { x: 0, y: 0 };
  private readonly cone = { angle: 0, dist: 0 };
  private cell = 1;
  private layout: FieldLayout | null = null;
  private shakeAmp = 0;
  /** Screen shake offset of the current frame. */
  shakeX = 0;
  shakeY = 0;
  /** Reduced motion: no flashes, no spinning, fewer particles. */
  calm = false;

  private quality: QualitySettings = QUALITY_LEVELS[0] as QualitySettings;
  /** Share of the next flying particle that is due; it appears once a whole one is reached. */
  private due = 0;
  private seed = 0;
  /** Battle time of the last frame, in ticks. */
  private lastTime = 0;

  private readonly atlas: SpriteAtlas;
  private readonly tex: EffectTextures;
  private readonly anim: Readonly<Record<FrameName, readonly QuadTexture[]>>;
  private readonly font: NumberFont;
  private readonly glyphX: number[] = [];

  constructor(layers: EffectLayers, atlas: SpriteAtlas, font: NumberFont) {
    this.atlas = atlas;
    this.font = font;
    const tex = atlas.fx;
    this.tex = tex;
    const frames = (name: FrameName): readonly QuadTexture[] => framesOf<QuadTexture>(tex, name);
    this.anim = {
      blast: frames('blast'),
      puff: frames('puff'),
      fire: frames('fire'),
      acid: frames('acid'),
      star: frames('star'),
      frostStar: frames('frostStar'),
      necroStar: frames('necroStar'),
      slash: frames('slash'),
      shock: frames('shock'),
      muzzle: frames('muzzle'),
      fireball: frames('fireball'),
      comet: frames('comet'),
      wisp: frames('wisp'),
      beam: frames('beam'),
      cloud: frames('cloud'),
      flame: frames('flame'),
    };
    const hidden = (s: Sprite, texture: QuadTexture, tint = 0xffffff): Sprite => {
      s.texture = texture;
      s.anchor.set(0.5);
      s.tint = tint;
      s.visible = false;
      return s;
    };
    for (let i = 0; i < MAX_ZONES; i++) {
      const z = new ZoneView();
      this.zones.push(z);
      layers.zones.addChild(hidden(z.sprite, tex.puddle));
    }
    this.ground = new Pool(MAX_MARKS, layers.zones);
    this.air = new Pool(MAX_PARTICLES, layers.fx);
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const p = new ProjectileView();
      this.projectiles.push(p);
      layers.zones.addChild(
        hidden(p.mark, tex.warn, 0xe6ff6a),
        hidden(p.shade, tex.flat, 0x1d1638),
      );
      layers.fx.addChild(hidden(p.tail, tex.streak), hidden(p.sprite, tex.arrow));
    }
    for (let i = 0; i < MAX_METEORS; i++) {
      const m = new MeteorView();
      this.meteors.push(m);
      layers.zones.addChild(
        hidden(m.shade, tex.flat, 0x1d1638),
        hidden(m.mark, tex.warn, 0xffd84a),
      );
      layers.fx.addChild(hidden(m.tail, tex.comet0), hidden(m.rock, tex.rock));
    }
    for (let i = 0; i < MAX_NUMBERS; i++) {
      const n = new NumberView();
      n.text.visible = false;
      this.numbers.push(n);
      layers.numbers.addChild(n.text);
    }
  }

  /** Largest usual scale of the 36 px number font for a cell size. */
  static numberScale(cell: number): number {
    return (cell / 96) * 1.2;
  }

  setLayout(layout: FieldLayout): void {
    this.cell = layout.cell;
    this.layout = layout;
  }

  /** Fewer particles and numbers from now on (economy mode); the ones on screen stay. */
  setQuality(quality: QualitySettings): void {
    this.quality = quality;
  }

  /** Drops everything that is on screen (new round, new session). */
  clear(): void {
    this.air.clear();
    this.ground.clear();
    for (const p of this.projectiles) this.retire(p);
    for (const m of this.meteors) m.show(false);
    for (const n of this.numbers) {
      n.active = false;
      n.text.visible = false;
    }
    for (const z of this.zones) {
      z.active = false;
      z.sprite.visible = false;
    }
    this.shakeAmp = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.lastTime = 0;
  }

  destroy(): void {
    this.clear();
  }

  // ---- spawning -----------------------------------------------------------------------

  /** Evenly spread numbers 0..1 that look random and are the same in every run. */
  private next(): number {
    this.seed = (this.seed + GOLDEN) % 1;
    return this.seed;
  }

  /**
   * Whether a small particle may be created. They come in swarms, so economy mode thins them out
   * evenly; fire balls, waves and beams, which show what happens, always appear.
   */
  private wanted(): boolean {
    const { particles, maxParticles } = this.quality;
    if (this.air.active >= maxParticles) return false;
    this.due += this.calm ? particles * CALM_PARTICLES : particles;
    if (this.due < 1) return false;
    this.due -= 1;
    return true;
  }

  private place(
    from: Particle | null,
    art: QuadTexture | readonly QuadTexture[],
    x: number,
    y: number,
    life: number,
    size0: number,
    size1: number,
  ): Particle {
    const p = from ?? this.nobody;
    const first = Array.isArray(art) ? (art[0] as QuadTexture) : (art as QuadTexture);
    p.frames = Array.isArray(art) ? (art as readonly QuadTexture[]) : null;
    p.x = x;
    p.y = y;
    p.life = 0;
    p.maxLife = life;
    p.vx = 0;
    p.vy = 0;
    p.gravity = 0;
    p.friction = 0;
    p.grow = 1;
    p.a0 = 1;
    p.hold = 0.6;
    p.shrink = 1;
    p.haste = HASTE;
    p.rot = 0;
    p.spin = 0;
    // Sizes are widths; the height follows the picture.
    const k = first.orig.height / first.orig.width;
    p.w0 = size0;
    p.w1 = size1;
    p.h0 = size0 * k;
    p.h1 = size1 * k;
    p.sprite.texture = first;
    p.sprite.tint = 0xffffff;
    p.sprite.alpha = 0;
    return p;
  }

  /** A particle above the units that always appears. */
  private show(
    art: QuadTexture | readonly QuadTexture[],
    x: number,
    y: number,
    life: number,
    size0: number,
    size1: number = size0,
  ): Particle {
    return this.place(this.air.take(), art, x, y, life, size0, size1);
  }

  /** One of a swarm of small particles, flying with (`vx`, `vy`) pixels per second. */
  private fling(
    art: QuadTexture | readonly QuadTexture[],
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size0: number,
    size1: number,
  ): Particle {
    const p = this.place(this.wanted() ? this.air.take() : null, art, x, y, life, size0, size1);
    p.vx = vx;
    p.vy = vy;
    p.friction = 2;
    return p;
  }

  /** A mark on the ground. */
  private mark(
    art: QuadTexture | readonly QuadTexture[],
    x: number,
    y: number,
    life: number,
    size0: number,
    size1: number,
    tint: number,
  ): Particle {
    const p = this.place(this.ground.take(), art, x, y, life, size0, size1);
    p.sprite.tint = tint;
    return p;
  }

  /** Shock wave on the ground: runs quickly to exactly `r` pixels, stops there and breaks up. */
  private wave(x: number, y: number, r: number, life: number, tint: number): void {
    const d = (r * 2) / EDGE;
    const p = this.mark(this.anim.shock, x, y, life, d * 0.35, d, tint);
    p.grow = 0.4;
  }

  /** Cloud of dust or smoke. */
  private puff(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    tint: number,
  ): Particle {
    const p = this.fling(this.anim.puff, x, y, vx, vy, life, size * 0.7, size);
    p.sprite.tint = tint;
    p.rot = this.next() * 0.8 - 0.4;
    p.hold = 0.78;
    return p;
  }

  /** Dust at the feet: lies below all figures, so that it hides none of them. */
  private lowPuff(x: number, y: number, vx: number, vy: number, life: number, size: number): void {
    if (!this.wanted()) return;
    const p = this.mark(this.anim.puff, x, y, life, size * 0.7, size, DUST);
    p.vx = vx;
    p.vy = vy;
    p.friction = 2;
    p.hold = 0.78;
  }

  /** Glowing splinter that points where it flies. */
  private splinter(
    x: number,
    y: number,
    angle: number,
    speed: number,
    life: number,
    size: number,
    tint: number,
  ): void {
    const p = this.fling(
      this.tex.streak,
      x,
      y,
      Math.cos(angle) * speed,
      Math.sin(angle) * speed,
      life,
      size,
      size * 0.35,
    );
    p.sprite.tint = tint;
    p.rot = angle;
  }

  /** Piece of stone, ice or bone, thrown up and falling down again. */
  private debris(
    art: QuadTexture,
    x: number,
    y: number,
    angle: number,
    speed: number,
    life: number,
    size: number,
    tint: number,
  ): void {
    const c = this.cell;
    const p = this.fling(
      art,
      x,
      y,
      Math.cos(angle) * speed,
      Math.sin(angle) * speed * 0.7 - c * 2,
      life,
      size,
      size * 0.8,
    );
    p.sprite.tint = tint;
    p.friction = 0.6;
    p.gravity = c * 8;
    p.rot = this.next() * TAU;
    p.spin = Math.cos(angle) >= 0 ? 7 : -7;
  }

  /** Star where a blow or a shot hits. */
  private star(name: 'star' | 'frostStar' | 'necroStar', x: number, y: number, size: number): void {
    const p = this.place(
      this.wanted() ? this.air.take() : null,
      this.anim[name],
      x,
      y,
      210,
      size * 0.75,
      size,
    );
    p.grow = 0.4;
    p.hold = 0.8;
    p.rot = this.next() * TAU;
    if (this.calm) p.a0 = 0.7;
  }

  /** Small dust cloud at the feet of a unit that dies; (`x`, `y`) is its ground point. */
  dust(x: number, y: number): void {
    const c = this.cell;
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.lowPuff(
        x + side * c * (0.3 + 0.1 * i),
        y + c * (i < 2 ? 0.08 : -0.08),
        side * c * (0.9 - 0.15 * i),
        -c * 0.15,
        480 + 30 * i,
        c * (i < 2 ? 0.62 : 0.5),
      );
    }
  }

  /** A heavy foot comes down: `size` of the cloud in cells. */
  step(x: number, y: number, size: number): void {
    const c = this.cell;
    const side = this.next() < 0.5 ? -1 : 1;
    this.lowPuff(x + side * c * 0.28, y, side * c * 0.6, -c * 0.12, 400, c * size * 1.3);
  }

  /**
   * Transition before the battle (D-045, about 0.9 s): clouds roll in from both sides over the
   * middle line of the field. With `reduced` motion they do not move, they only fade.
   */
  introSmoke(reduced: boolean): void {
    const l = this.layout;
    if (l === null) return;
    const c = this.cell;
    const midY = l.top + l.height / 2;
    const cols = 7;
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < cols; i++) {
        const n = row * cols + i;
        const u = (i + (row % 2) * 0.5) / (cols - 0.5);
        const x = l.left + u * l.width;
        const y = midY + (row - 1) * c * 0.95 + Math.sin(i * 2.1 + row) * c * 0.25;
        // Left half drifts to the right, right half to the left: they meet in the middle.
        const dir = u < 0.5 ? 1 : -1;
        const speed = reduced ? 0 : dir * c * (2 + 1.2 * Math.abs(Math.sin(i * 1.7 + row)));
        const size = c * (3.4 + 0.5 * (n % 3));
        const p = this.show(
          this.anim.cloud[n % 2] as QuadTexture,
          x - speed * 0.25,
          y,
          INTRO_MS * (0.86 + 0.07 * (n % 3)),
          reduced ? size : size * 0.55,
          size,
        );
        p.vx = speed;
        p.friction = 1;
        p.grow = 0.35;
        p.hold = reduced ? 0.55 : 0.86;
        p.shrink = reduced ? 1 : 0.25;
        p.a0 = reduced ? 0.6 : 1;
        p.sprite.tint = n % 2 === 0 ? 0xf1e6c8 : 0xdccfae;
      }
    }
  }

  /** Smoke cloud of the assassin's jump, and the mark where it comes out of the shadows. */
  jumpSmoke(fromX: number, fromY: number, toX: number, toY: number): void {
    const c = this.cell;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.5;
      this.puff(
        fromX + Math.cos(a) * c * 0.25,
        fromY - c * 0.35 + Math.sin(a) * c * 0.2,
        Math.cos(a) * c * 0.9,
        Math.sin(a) * c * 0.5 - c * 0.5,
        520 + 40 * (i % 3),
        c * (0.95 + 0.15 * (i % 2)),
        i % 2 === 0 ? SHADOW_SMOKE : 0x55407c,
      );
    }
    this.wave(toX, toY, c * 0.85, 360, 0xc79bff);
    for (let i = 0; i < 6; i++) {
      this.splinter(toX, toY - c * 0.4, (i / 6) * TAU + 0.5, c * 3.4, 260, c * 0.5, 0xd9b8ff);
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      const dx = Math.cos(a);
      this.puff(toX + dx * c * 0.4, toY, dx * c * 0.7, -c * 0.2, 420, c * 0.62, SHADOW_SMOKE);
    }
  }

  /** The ball of fire of a radius of `r` pixels. */
  private blast(x: number, y: number, r: number, life: number): void {
    const d = (r * 2) / EDGE;
    const p = this.show(this.anim.blast, x, y, life, d);
    // The solid pictures are over soon, then the smoke becomes see-through.
    p.haste = BLAST_HASTE;
    p.hold = 0.35;
    // Reduced motion: without the white flash at the beginning.
    if (this.calm) p.life = life * 0.09;
  }

  /** Explosion of a TNT or a meteor. `r` is the blast radius in pixels. */
  explosion(x: number, y: number, r: number): void {
    const c = this.cell;
    const scorch = this.mark(this.tex.splat, x, y, 1100, r * 1.3, r * 1.9, 0x3a2838);
    scorch.a0 = 0.55;
    scorch.grow = 0.2;
    scorch.hold = 0.35;
    this.wave(x, y, r, 460, 0xffe2a0);
    this.blast(x, y, r, BLAST_MS);
    for (let i = 0; i < 9; i++) {
      const a = ((i + 0.5 * this.next()) / 9) * TAU;
      this.splinter(
        x + Math.cos(a) * r * 0.55,
        y + Math.sin(a) * r * 0.55,
        a,
        r * (3 + (i % 3)),
        320 + 60 * (i % 3),
        c * 0.6,
        i % 2 === 0 ? 0xffe36a : 0xffa53a,
      );
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.9;
      // The smoke rises when the fire has burnt out.
      this.puff(
        x + Math.cos(a) * r * 0.85,
        y + Math.sin(a) * r * 0.75,
        Math.cos(a) * c * 0.3,
        -c * 0.8,
        620,
        c * 0.7,
        0x9a8ca8,
      ).life = -190;
    }
    this.shake(Math.min(c * 0.4, r * 0.28), c * 0.6);
  }

  /** Healing beam from the flower of the healer to its target, with petals and plus signs. */
  healBeam(x0: number, y0: number, x1: number, y1: number): void {
    const c = this.cell;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const beam = this.show(
      this.anim.beam,
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      340,
      Math.max(Math.hypot(dx, dy), 4),
    );
    beam.rot = Math.atan2(dy, dx);
    beam.h0 = beam.h1 = c * 0.42;
    beam.hold = 0.7;
    this.wave(x1, y1 + c * 0.5, c * 0.55, 420, 0x9dffb8);
    for (let i = 0; i < 6; i++) {
      const side = (i - 2.5) / 2.5;
      const sign = i % 3 === 1;
      const p = this.fling(
        sign ? this.tex.plus : this.tex.petal,
        x1 + side * c * 0.42,
        y1 + c * (0.15 - 0.2 * (i % 2)),
        side * c * 0.35,
        -c * (1.3 + 0.35 * (i % 3)),
        620 + i * 30,
        c * (sign ? 0.3 : 0.2),
        c * (sign ? 0.36 : 0.26),
      );
      p.friction = 1.2;
      if (!sign) {
        p.rot = this.next() * TAU;
        p.spin = side > 0 ? 3 : -3;
      }
    }
  }

  /**
   * A blow of `figure` standing at (`x`, `y`) that hits (`tx`, `ty`): the trace of the weapon,
   * whose tip is at (`tipX`, `tipY`), and a star. All points at the height of the bodies.
   */
  strike(
    figure: FigureId,
    size: number,
    x: number,
    y: number,
    tipX: number,
    tipY: number,
    tx: number,
    ty: number,
  ): void {
    const c = this.cell;
    const dx = tx - x;
    const dy = ty - y;
    const len = Math.max(Math.hypot(dx, dy), 1e-3);
    const ux = dx / len;
    const uy = dy / len;
    const cells = slashSize(figure) * Math.sqrt(size);
    if (cells > 0 && this.wanted()) {
      const h = cells * c;
      // The bulge lies just in front of the weapon.
      const weapon = clamp((tipX - x) * ux + (tipY - y) * uy + c * 0.12, c * 0.78, c * 1.1);
      // Figures are drawn upwards from their feet: past the head when the target is above.
      const reach = weapon + c * 0.35 * Math.max(0, -uy);
      const back = h * 0.24;
      const w = (h * 80) / 128;
      const p = this.show(
        this.anim.slash,
        x + ux * (reach - back),
        y + uy * (reach - back),
        190,
        w,
      );
      p.rot = Math.atan2(dy, dx);
      // Always swung from above.
      if (dx < 0) p.h0 = p.h1 = -h;
      p.hold = 0.75;
    }
    this.star('star', tx - ux * c * 0.2, ty - uy * c * 0.2, c * (cells >= 1.2 ? 0.8 : 0.6));
  }

  /** Starts a projectile of `card`'s kind at (`sx`, `sy`), the tip of the weapon. */
  shot(
    id: number,
    card: CardId,
    sx: number,
    sy: number,
    targetId: number,
    launchTick: number,
    impactTick: number,
    tx: number,
    ty: number,
  ): void {
    const c = this.cell;
    const p = this.launch(id, sx, sy, tx, ty - c * 0.45, launchTick, impactTick);
    if (p === null) return;
    const { sprite: s, tail } = p;
    const { tex, anim } = this;
    const style = shotStyle(card);
    p.targetId = targetId;
    p.style = style;
    p.lob = false;
    switch (style) {
      case 'arrow':
        this.dress(s, tex.arrow, c * 1.05);
        this.dress(tail, tex.streak, c, 0xfff6dc);
        tail.height = c * 0.13;
        break;
      case 'bullet': {
        this.dress(s, tex.bullet, c * 0.32);
        this.dress(tail, tex.streak, c, 0xe9e4f0);
        tail.height = c * 0.16;
        const a = Math.atan2(p.y1 - sy, p.x1 - sx);
        for (let i = 0; i < 2; i++) {
          this.puff(
            sx + Math.cos(a) * c * 0.45 * i,
            sy + Math.sin(a) * c * 0.45 * i,
            Math.cos(a) * c * (0.4 + 0.5 * i),
            Math.sin(a) * c * (0.4 + 0.5 * i) - c * 0.5,
            520 + 60 * i,
            c * (0.72 - 0.16 * i),
            0xf2eef6,
          );
        }
        const flash = this.show(
          this.anim.muzzle,
          sx + Math.cos(a) * c * 0.45,
          sy + Math.sin(a) * c * 0.45,
          170,
          c * 1.05,
        );
        flash.rot = a;
        flash.hold = 0.8;
        if (this.calm) flash.life = 100;
        break;
      }
      case 'fireball':
        this.dress(s, anim.fireball[0] as QuadTexture, c * 0.85);
        break;
      case 'skull':
        this.dress(s, tex.skull, c * 0.42);
        this.dress(tail, anim.wisp[0] as QuadTexture, c * 1.05);
        break;
      case 'ice':
        this.dress(s, tex.shard, c * 0.72);
        this.dress(tail, tex.streak, c, 0x9be8ff);
        tail.height = c * 0.3;
        this.star('frostStar', sx, sy, c * 0.5);
        break;
      case 'petal':
        this.dress(s, tex.petal, c * 0.4);
        break;
    }
  }

  private dress(s: Sprite, texture: QuadTexture, width: number, tint = 0xffffff): void {
    s.texture = texture;
    s.width = width;
    s.scale.y = s.scale.x;
    s.tint = tint;
    s.alpha = 1;
    s.visible = true;
  }

  /** Takes a free projectile and sets its way. */
  private launch(
    id: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    launchTick: number,
    impactTick: number,
  ): ProjectileView | null {
    for (const p of this.projectiles) {
      if (p.active) continue;
      p.active = true;
      p.id = id;
      p.launchTick = launchTick;
      p.impactTick = Math.max(impactTick, launchTick + 1);
      p.x0 = x0;
      p.y0 = y0;
      p.x1 = x1;
      p.y1 = y1;
      p.trailed = 0;
      return p;
    }
    return null;
  }

  private retire(p: ProjectileView): void {
    p.active = false;
    p.sprite.visible = false;
    p.tail.visible = false;
    p.shade.visible = false;
    p.mark.visible = false;
  }

  /** Lingering area: a spore cloud or an acid puddle. */
  zone(id: number, kind: ZoneKind, x: number, y: number, radiusPx: number, endTick: number): void {
    for (const z of this.zones) {
      if (z.active && z.id === id) return;
    }
    for (const z of this.zones) {
      if (z.active) continue;
      z.active = true;
      z.id = id;
      z.kind = kind;
      z.x = x;
      z.y = y;
      z.radius = radiusPx;
      z.endTick = endTick;
      z.phase = (id * 1.7) % TAU;
      z.age = 0;
      z.speckMs = 0;
      z.sprite.texture = zoneLook(kind).bubbles ? this.tex.puddle : this.tex.spores;
      z.sprite.rotation = z.phase;
      z.sprite.position.set(x, y);
      z.sprite.visible = true;
      return;
    }
  }

  /**
   * Lobbed shell (beetle): a slow shell on a parabola from (`x0`, `y0`) to the ground point
   * (`x1`, `y1`), with its shadow on the ground and a mark of the exact blast radius `radiusPx`.
   */
  lob(
    id: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    launchTick: number,
    impactTick: number,
    radiusPx: number,
  ): void {
    const c = this.cell;
    const p = this.launch(id, x0, y0, x1, y1, launchTick, impactTick);
    if (p === null) return;
    p.targetId = 0;
    p.lob = true;
    p.arc = lobArcHeight(Math.hypot(x1 - x0, y1 - y0), c);
    p.markRadius = radiusPx;
    this.dress(p.sprite, this.tex.shell, c * 0.5);
    p.tail.visible = false;
    p.mark.position.set(x1, y1);
    p.mark.width = p.mark.height = (radiusPx * 2) / EDGE;
    p.mark.rotation = 0;
    p.mark.visible = true;
    p.shade.visible = true;
    const flash = this.show(this.anim.muzzle, x0, y0 - c * 0.4, 170, c * 0.9);
    flash.rot = -Math.PI / 2;
    flash.sprite.tint = 0xe6ff9a;
    if (this.calm) flash.life = 100;
    for (let i = 0; i < 3; i++) {
      this.puff(x0, y0, (i - 1) * c * 0.8, -c * 0.6, 480, c * 0.62, 0xeef5d2);
    }
  }

  /** Area hit of `kind` around (`x`, `y`) with a radius of `radiusPx`. */
  impact(kind: ImpactKind, x: number, y: number, radiusPx: number): void {
    const c = this.cell;
    switch (kind) {
      case 'shell':
        this.acidBurst(x, y, radiusPx);
        break;
      case 'splash':
        this.splash(x, y, radiusPx);
        break;
      case 'quake':
        this.quake(x, y, radiusPx);
        break;
      case 'nova':
        this.nova(x, y, radiusPx);
        break;
      case 'meteor':
        this.meteor(x, y, radiusPx);
        return; // shake comes with the landing
    }
    this.shake(c * impactShake(kind), c * 0.6);
  }

  /** Acid and steam burst of a beetle shell. */
  private acidBurst(x: number, y: number, r: number): void {
    const c = this.cell;
    const pool = this.mark(this.tex.splat, x, y, 700, r * 0.9, (r * 2) / EDGE, ACID);
    pool.grow = 0.25;
    pool.hold = 0.5;
    this.wave(x, y, r, 420, 0xf0ff9a);
    const splash = this.show(this.anim.acid, x, y, 340, r * 1.5, r * 2);
    splash.grow = 0.4;
    splash.hold = 0.8;
    splash.rot = this.next() * TAU;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      this.puff(
        x + Math.cos(a) * r * 0.5,
        y + Math.sin(a) * r * 0.4,
        Math.cos(a) * c * 0.4,
        -c * 0.7,
        540,
        c * 0.7,
        0xe9f7b4,
      ).life = -120;
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      this.debris(
        this.tex.speck,
        x + Math.cos(a) * r * 0.7,
        y + Math.sin(a) * r * 0.7,
        a,
        r * 1.4,
        460,
        c * 0.22,
        ACID,
      );
    }
  }

  /** Small fireball of the pyromancer and the whelp. */
  private splash(x: number, y: number, r: number): void {
    const c = this.cell;
    this.wave(x, y, r, 380, 0xffc46a);
    this.blast(x, y, r, 330);
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.6 * this.next()) / 5) * TAU;
      this.splinter(
        x + Math.cos(a) * r * 0.5,
        y + Math.sin(a) * r * 0.5,
        a,
        r * 3.2,
        300,
        c * 0.45,
        i % 2 === 0 ? 0xffe36a : 0xffa53a,
      );
    }
  }

  /** Earthquake of the golem: cracks in the ground, a shock wave, dust and stones. */
  private quake(x: number, y: number, r: number): void {
    const c = this.cell;
    const d = (r * 2) / EDGE;
    const cracks = this.mark(this.tex.crack, x, y, 1000, d * 0.5, d, 0xffffff);
    cracks.grow = 0.16;
    cracks.hold = 0.5;
    cracks.rot = this.next() * TAU;
    this.wave(x, y, r, 520, 0xf0d8a8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.2;
      this.puff(
        x + Math.cos(a) * r * 0.72,
        y + Math.sin(a) * r * 0.72,
        Math.cos(a) * c * 0.6,
        Math.sin(a) * c * 0.4 - c * 0.25,
        520 + 60 * (i % 3),
        c * (0.72 + 0.14 * (i % 2)),
        i % 2 === 0 ? DUST : 0xc9ae7c,
      );
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.5;
      this.debris(
        this.tex.chip,
        x + Math.cos(a) * r * 0.4,
        y + Math.sin(a) * r * 0.4,
        a,
        c * 1.2,
        520,
        c * (0.22 + 0.08 * (i % 2)),
        PALETTE.stoneLight,
      );
    }
  }

  /** Frost nova: ice crystals shoot out of the ground up to the exact radius. */
  private nova(x: number, y: number, r: number): void {
    const c = this.cell;
    const d = (r * 2) / EDGE;
    const bloom = this.mark(this.tex.bloom, x, y, 850, d * 0.3, d, 0xffffff);
    bloom.grow = 0.22;
    bloom.hold = 0.6;
    this.wave(x, y, r, 520, FROST);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.1;
      this.debris(
        this.tex.chip,
        x + Math.cos(a) * r * 0.5,
        y + Math.sin(a) * r * 0.5,
        a,
        r * 0.9,
        500,
        c * (0.2 + 0.08 * (i % 2)),
        0xaee9ff,
      );
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.6;
      const p = this.fling(
        this.tex.snow,
        x + Math.cos(a) * r * 0.6,
        y + Math.sin(a) * r * 0.6,
        Math.cos(a) * c * 0.4,
        -c * 0.6,
        700,
        c * 0.26,
        c * 0.34,
      );
      p.spin = 1.5;
    }
  }

  /** Meteor: falls from above onto the target (display only), then a big explosion. */
  private meteor(x: number, y: number, r: number): void {
    for (const m of this.meteors) {
      if (m.active) continue;
      m.show(true);
      m.life = 0;
      m.x = x;
      m.y = y;
      m.radius = r;
      m.mark.position.set(x, y);
      m.mark.width = m.mark.height = (r * 2) / EDGE;
      m.shade.position.set(x, y);
      return;
    }
    // No free slot: show the landing at once.
    this.land(x, y, r);
  }

  private land(x: number, y: number, r: number): void {
    const c = this.cell;
    const d = (r * 2) / EDGE;
    this.explosion(x, y, r);
    const cracks = this.mark(this.tex.crack, x, y, 1000, d * 0.6, d, 0xffffff);
    cracks.grow = 0.14;
    cracks.hold = 0.5;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.2;
      this.debris(
        this.tex.chip,
        x + Math.cos(a) * r * 0.5,
        y + Math.sin(a) * r * 0.5,
        a,
        r * 1.5,
        560,
        c * (0.28 + 0.1 * (i % 2)),
        0xb08a80,
      );
    }
    this.shake(c * impactShake('meteor'), c * 0.9);
  }

  /**
   * Fire breath from the mouth at (`ox`, `oy`) towards (`tx`, `ty`). The burning ground is the
   * exact area: a quarter circle of `rangePx` pixels around the ground point (`gx`, `gy`).
   */
  breath(
    ox: number,
    oy: number,
    tx: number,
    ty: number,
    gx: number,
    gy: number,
    rangePx: number,
  ): void {
    const c = this.cell;
    const dir = Math.atan2(ty - gy, tx - gx);
    const w = rangePx / CONE_EDGE;
    const area = this.mark(
      this.tex.cone,
      gx + Math.cos(dir) * w * 0.5,
      gy + Math.sin(dir) * w * 0.5,
      480,
      w,
      w,
      0xffffff,
    );
    area.rot = dir;
    area.a0 = 0.7;
    area.hold = 0.35;
    const o = this.cone;
    for (let i = 0; i < 18; i++) {
      // Not quite to the edge, as the flames have a size themselves.
      coneSample(i, BREATH_HALF_ANGLE * 0.85, rangePx * 0.88, o);
      const life = 300 + (i % 4) * 50;
      const a = dir + o.angle;
      // None ends on the whelp itself, which hovers above the near end of the cone.
      const far = rangePx * 0.42 + o.dist * 0.52;
      const dx = gx + Math.cos(a) * far - ox;
      const dy = gy + Math.sin(a) * far - oy;
      // With this friction a flame flies `1 / reach` of its starting speed (per second) in all.
      const friction = 7;
      const reach = friction / (1 - Math.exp((-friction * life) / 1000));
      const p = this.fling(
        this.anim.fire,
        ox + Math.cos(dir) * c * 0.15,
        oy + Math.sin(dir) * c * 0.15,
        dx * reach,
        dy * reach,
        life,
        c * 0.25,
        c * (0.75 + 0.18 * (i % 3)),
      );
      p.friction = friction;
      // One after the other out of the mouth, not as one lump.
      p.life = -(i % 6) * 16;
      p.rot = this.next() * TAU;
      p.hold = 0.8;
    }
  }

  /** Appear effect of a unit that showed up in mid-battle at (`x`, `y`). */
  summon(style: SummonStyle, x: number, y: number): void {
    const c = this.cell;
    switch (style) {
      case 'bones': {
        this.runes(x, y, c * 1.7, 700, 0x9dff7a);
        this.clouds(4, x, y, 0x8d6fc0);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + 0.4;
          this.debris(this.tex.bone, x, y, a, c * 1.1, 480, c * 0.34, 0xffffff);
        }
        break;
      }
      case 'light': {
        this.runes(x, y, c * 1.7, 760, 0xffe27a);
        const col = this.show(this.tex.column, x, y - c * 1.05, 560, c * 0.5, c * 1.0);
        col.h0 = col.h1 = c * 2.6;
        col.grow = 0.25;
        col.hold = 0.35;
        col.a0 = this.calm ? 0.6 : 0.9;
        for (let i = 0; i < 6; i++) {
          const p = this.fling(
            this.tex.spark,
            x + (i - 2.5) * c * 0.2,
            y - c * 0.1 * (i % 3),
            0,
            -c * (1.2 + (i % 3) * 0.4),
            600 + i * 30,
            c * 0.34,
            c * 0.16,
          );
          p.sprite.tint = 0xfff2b0;
          p.friction = 0.8;
        }
        break;
      }
      case 'ghost':
        this.runes(x, y, c * 1.6, 640, 0x9ffbe0);
        for (let i = 0; i < 4; i++) {
          this.puff(
            x + (i - 1.5) * c * 0.3,
            y - c * 0.15 * (i % 3),
            (i - 1.5) * c * 0.15,
            -c * (0.8 + 0.25 * (i % 3)),
            640,
            c * (0.6 + 0.12 * (i % 2)),
            i % 2 === 0 ? 0xc9fff0 : 0x8fe6d2,
          );
        }
        break;
      case 'zombie': {
        const hole = this.mark(this.tex.crack, x, y, 900, c * 0.7, c * 1.5, 0xffffff);
        hole.grow = 0.2;
        this.clouds(4, x, y, EARTH);
        for (let i = 0; i < 6; i++) {
          this.debris(
            this.tex.chip,
            x,
            y,
            (i / 6) * TAU + 0.3,
            c * 1.1,
            500,
            c * (0.2 + 0.07 * (i % 2)),
            i % 3 === 0 ? PALETTE.zombie : 0x9a6f45,
          );
        }
        break;
      }
      case 'dust':
        this.clouds(4, x, y, DUST);
        break;
    }
  }

  /** Circle of runes on the ground, turning slowly. */
  private runes(x: number, y: number, size: number, life: number, tint: number): void {
    const p = this.mark(this.tex.rune, x, y, life, size * 0.4, size, tint);
    p.grow = 0.3;
    p.hold = 0.55;
    p.spin = this.calm ? 0 : 1.6;
  }

  /** `n` clouds rolling away from a unit that has just come up. */
  private clouds(n: number, x: number, y: number, tint: number): void {
    const c = this.cell;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.5;
      this.puff(
        x + Math.cos(a) * c * 0.3,
        y + Math.sin(a) * c * 0.15,
        Math.cos(a) * c * 1.1,
        Math.sin(a) * c * 0.45 - c * 0.15,
        440 + 50 * (i % 2),
        c * 0.66,
        tint,
      );
    }
  }

  /** Adds screen shake (pixels), never above `cap`. */
  shake(amount: number, cap: number): void {
    if (amount <= 0) return;
    this.shakeAmp = Math.min(this.shakeAmp + amount, Math.max(cap, this.shakeAmp));
  }

  /** A spark flying off the fuse of a burning TNT; livelier and brighter the closer the blast. */
  fuseSpark(x: number, y: number, intensity: number): void {
    const c = this.cell;
    this.splinter(
      x,
      y,
      -Math.PI / 2 + (this.next() - 0.5) * 4.2,
      c * (1.6 + 2.2 * this.next()) * (0.7 + 0.6 * intensity),
      170 + 130 * this.next(),
      c * (0.3 + 0.2 * intensity),
      this.next() < 0.5 ? 0xffe36a : 0xffa02e,
    );
  }

  /**
   * Many hits in the same instant (TNT blast) land on neighbouring units whose numbers
   * would pile up: a fresh number near other fresh ones is fanned out sideways and upwards.
   */
  private fanOut(x: number, y: number): { dx: number; dy: number } {
    const c = this.cell;
    let near = 0;
    for (const n of this.numbers) {
      if (!n.active || n.life > FAN_WINDOW_MS) continue;
      if (Math.abs(n.x - x) < c * 0.4 && Math.abs(n.y - y) < c * 0.3) near++;
    }
    if (near === 0) return { dx: 0, dy: 0 };
    const side = near % 2 === 1 ? 1 : -1;
    return { dx: side * Math.ceil(near / 2) * c * 0.17, dy: -(near % 3) * c * 0.11 };
  }

  /** Puts the characters of `text` into the number view. */
  private write(n: NumberView, text: string, tint: number): void {
    layoutNumber(this.font, text, this.glyphX);
    for (let i = 0; i < Math.max(text.length, n.glyphs.length); i++) {
      let s = n.glyphs[i];
      if (s === undefined) {
        s = new Sprite();
        n.glyphs.push(s);
        n.text.addChild(s);
      }
      const glyph = i < text.length ? this.atlas.glyph(text.charAt(i)) : undefined;
      s.visible = glyph !== undefined;
      if (glyph === undefined) continue;
      s.texture = glyph.texture;
      s.anchor.set(glyph.anchorX, glyph.anchorY);
      s.position.set(this.glyphX[i] as number, 0);
      s.tint = tint;
    }
  }

  number(x: number, y: number, amount: number, kind: NumberKind): void {
    for (let i = 0; i < this.quality.maxNumbers; i++) {
      const n = this.numbers[i] as NumberView;
      if (n.active) continue;
      const fan = this.fanOut(x, y);
      n.active = true;
      n.life = 0;
      n.size = numberSize(amount);
      n.x = x + (((amount * 13) % 7) - 3) * this.cell * 0.04 + fan.dx;
      n.y = y + fan.dy;
      this.write(n, kind === 'heal' ? `+${amount}` : String(amount), NUMBER_COLORS[kind]);
      n.text.visible = true;
      return;
    }
  }

  // ---- per frame ----------------------------------------------------------------------

  update(battle: BattleState, views: UnitViews, alpha: number, dt: number, now: number): void {
    const time = battle.tick + alpha;
    const pace = effectPace(time - this.lastTime, dt);
    this.lastTime = time;
    const ms = dt * pace;
    this.air.update(ms);
    this.ground.update(ms);
    this.updateProjectiles(time, views, now);
    this.updateMeteors(ms);
    this.updateZones(time, ms);
    this.updateNumbers(dt);
    this.shakeAmp *= Math.exp(-dt / SHAKE_DECAY_MS);
    if (this.shakeAmp < 0.05 || !this.quality.shake) {
      this.shakeAmp = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    } else {
      this.shakeX = Math.sin(now * 0.091) * this.shakeAmp;
      this.shakeY = Math.cos(now * 0.117) * this.shakeAmp;
    }
  }

  private updateProjectiles(time: number, views: UnitViews, now: number): void {
    const c = this.cell;
    for (const p of this.projectiles) {
      if (!p.active) continue;
      const progress = flightProgress(time, p.launchTick, p.impactTick);
      if (p.lob) {
        if (progress >= 1) this.retire(p);
        else this.updateLob(p, progress);
        continue;
      }
      const target = views.get(p.targetId);
      const alive = target !== undefined && !target.dying;
      if (alive) {
        p.x1 = target.sx;
        p.y1 = target.sy - target.lift - c * 0.45;
      }
      if (progress >= 1) {
        this.arrive(p, alive);
        this.retire(p);
        continue;
      }
      const t = clamp(progress, 0, 1);
      const dx = p.x1 - p.x0;
      const dy = p.y1 - p.y0;
      const way = Math.hypot(dx, dy) * t;
      const angle = Math.atan2(dy, dx);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x = p.x0 + dx * t;
      const y = p.y0 + dy * t;
      const { sprite: s, tail } = p;
      s.position.set(x, y);
      switch (p.style) {
        case 'arrow':
          s.rotation = angle;
          this.streak(tail, x - cos * c * 0.4, y - sin * c * 0.4, angle, Math.min(way, c * 1.3));
          break;
        case 'bullet':
          this.streak(tail, x, y, angle, Math.min(way, c * 1.8));
          break;
        case 'fireball':
          s.texture = this.anim.fireball[Math.floor(now / 55) % 3] as QuadTexture;
          s.rotation = angle;
          if (way - p.trailed > c * 0.55) {
            p.trailed = way;
            const f = this.fling(
              this.anim.fire,
              x - cos * c * 0.4,
              y - sin * c * 0.4,
              0,
              -c * 0.3,
              300,
              c * 0.34,
              c * 0.4,
            );
            f.life = 90; // starts as a flame, not as a flash
          }
          break;
        case 'skull':
          tail.texture = this.anim.wisp[Math.floor(now / 70) % 2] as QuadTexture;
          tail.rotation = angle;
          tail.position.set(x - cos * c * 0.2, y - sin * c * 0.2);
          s.rotation = 0.12 * Math.sin(now * 0.02);
          break;
        case 'ice':
          s.rotation = angle;
          this.streak(tail, x, y, angle, Math.min(way, c * 1.7));
          if (way - p.trailed > c * 0.6) {
            p.trailed = way;
            const side = this.next() - 0.5;
            const f = this.fling(
              this.tex.spark,
              x - sin * side * c * 0.4,
              y + cos * side * c * 0.4,
              0,
              c * 0.4,
              320,
              c * 0.3,
              c * 0.1,
            );
            f.sprite.tint = FROST;
          }
          break;
        case 'petal':
          s.rotation = now * 0.012;
          break;
      }
    }
  }

  /** The tail of a projectile: a streak that ends at (`x`, `y`). */
  private streak(s: Sprite, x: number, y: number, angle: number, long: number): void {
    s.position.set(x - Math.cos(angle) * long * 0.5, y - Math.sin(angle) * long * 0.5);
    s.width = Math.max(1, long);
    s.rotation = angle;
    s.alpha = 0.85;
  }

  /** A shot arrives, or comes to nothing because its target has died. */
  private arrive(p: ProjectileView, hit: boolean): void {
    const c = this.cell;
    const { x1: x, y1: y } = p;
    if (!hit) {
      if (p.style !== 'fireball') this.puff(x, y, 0, -c * 0.3, 300, c * 0.35, SMOKE);
      return;
    }
    const back = Math.atan2(p.y0 - y, p.x0 - x);
    switch (p.style) {
      case 'arrow':
        this.star('star', x, y, c * 0.55);
        break;
      case 'bullet':
        this.star('star', x, y, c * 0.85);
        for (let i = 0; i < 3; i++) {
          this.splinter(x, y, back + (i - 1) * 0.6, c * 4, 220, c * 0.4, 0xffe9a8);
        }
        break;
      case 'skull':
        this.star('necroStar', x, y, c * 0.75);
        for (let i = 0; i < 3; i++) {
          this.puff(x, y, (i - 1) * c * 0.8, -c * 0.7, 420, c * 0.44, 0x8df07a);
        }
        break;
      case 'ice':
        this.star('frostStar', x, y, c * 0.8);
        for (let i = 0; i < 4; i++) {
          this.debris(this.tex.chip, x, y, back + (i - 1.5) * 0.7, c * 1.5, 380, c * 0.2, 0xaee9ff);
        }
        break;
      case 'petal':
        this.star('star', x, y, c * 0.45);
        break;
      case 'fireball':
        break; // the engine reports the blast
    }
  }

  private updateLob(p: ProjectileView, progress: number): void {
    const c = this.cell;
    const t = clamp(progress, 0, 1);
    const pt = lobPoint(t, p.x0, p.y0, p.x1, p.y1, p.arc, this.scratch);
    const high = 4 * t * (1 - t);
    const s = p.sprite;
    s.position.set(pt.x, pt.y);
    s.rotation = t * 9;
    s.width = c * (0.5 + 0.2 * high);
    s.scale.y = s.scale.x;
    // The shadow runs along the ground to the place of the hit; it is smaller below a high shell.
    const ground = p.y0 + c * 0.6;
    p.shade.position.set(pt.x, ground + (p.y1 - ground) * t);
    p.shade.width = c * (0.5 - 0.18 * high);
    p.shade.height = c * (0.28 - 0.1 * high);
    p.shade.alpha = 0.45 - 0.15 * high;
    if (t - p.trailed > 0.07) {
      p.trailed = t;
      this.puff(pt.x, pt.y, 0, 0, 340, c * 0.42, 0xdff0a8);
    }
    p.mark.alpha = Math.min(1, t * 12) * (0.6 + 0.4 * t);
    if (!this.calm) p.mark.rotation = t * 2.4;
  }

  private updateMeteors(dt: number): void {
    const c = this.cell;
    for (const m of this.meteors) {
      if (!m.active) continue;
      m.life += dt;
      const t = m.life / METEOR_FALL_MS;
      if (t >= 1) {
        m.show(false);
        this.land(m.x, m.y, m.radius);
        continue;
      }
      const pt = meteorPoint(t, m.x, m.y, c * 8, this.scratch);
      m.rock.position.set(pt.x, pt.y);
      m.rock.width = m.rock.height = c * 1.15;
      m.rock.rotation = t * 3;
      // The head of the flames lies on the stone; they stream back along the way.
      const angle = Math.atan2(8, 2.4);
      m.tail.texture = this.anim.comet[Math.floor(m.life / 45) % 2] as QuadTexture;
      m.tail.width = c * 3.6;
      m.tail.scale.y = m.tail.scale.x;
      m.tail.rotation = angle;
      m.tail.position.set(pt.x - Math.cos(angle) * c * 0.98, pt.y - Math.sin(angle) * c * 0.98);
      m.shade.width = m.shade.height = m.radius * (0.4 + 0.9 * t);
      m.shade.alpha = 0.2 + 0.25 * t;
      m.mark.alpha = Math.min(1, t * 6);
      m.mark.rotation = this.calm ? 0 : t * 0.6;
    }
  }

  private updateZones(time: number, dt: number): void {
    const c = this.cell;
    for (const z of this.zones) {
      if (!z.active) continue;
      z.age += dt;
      const remaining = z.endTick - time;
      if (remaining <= 0) {
        z.active = false;
        z.sprite.visible = false;
        continue;
      }
      const look = zoneLook(z.kind);
      const f = clamp(remaining / 8, 0, 1);
      const s = z.sprite;
      s.width = s.height = ((z.radius * 2) / EDGE) * (0.5 + 0.5 * easeOut(z.age / 220));
      s.alpha = look.alpha * f;
      if (!look.bubbles && !this.calm) s.rotation = z.phase + z.age * 0.00025;
      z.speckMs += dt;
      if (z.speckMs < (look.bubbles ? 170 : 150)) continue;
      z.speckMs = 0;
      const a = this.next() * TAU;
      const rr = z.radius * (0.15 + 0.65 * this.next());
      const px = z.x + Math.cos(a) * rr;
      const py = z.y + Math.sin(a) * rr;
      // Bubbles swell on the puddle and pop; spores rise.
      const p = look.bubbles
        ? this.fling(this.tex.bubble, px, py, 0, -c * 0.1, 520, c * 0.1, c * 0.3)
        : this.fling(this.tex.speck, px, py, 0, -c * 0.7, 800, c * 0.12, c * 0.17);
      p.sprite.tint = look.speck;
      p.a0 = f;
      p.hold = 0.8;
    }
  }

  private updateNumbers(dt: number): void {
    const c = this.cell;
    for (const n of this.numbers) {
      if (!n.active) continue;
      n.life += dt;
      const t = n.life / NUMBER_MS;
      if (t >= 1) {
        n.active = false;
        n.text.visible = false;
        continue;
      }
      // Hop up fast, then drift; fade out in the last third.
      const rise = 1 - (1 - Math.min(1, t * 1.6)) * (1 - Math.min(1, t * 1.6));
      n.text.position.set(n.x, n.y - rise * c * 1.1 - t * c * 0.3);
      let pop = 1;
      if (!this.calm)
        pop = t < 0.1 ? 0.6 + (t / 0.1) * 0.65 : 1.25 - Math.min(0.25, (t - 0.1) * 1.5);
      // Half the former size (c / 48); the bitmap font stays at 36 px, so it is only scaled down.
      n.text.scale.set((c / 96) * pop * n.size);
      n.text.alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
    }
  }
}
