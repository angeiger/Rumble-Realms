/**
 * The one texture atlas of the battle (SPEC 15): all figures, team rings, effect textures and
 * digits of the floating numbers in a single texture, so that everything that moves is drawn
 * with one draw call. Built at the resolution the screen needs, and again when that changes.
 *
 * Two kinds of pictures go in: small drawings (packed as one block) and the rendered sprite sheets
 * of the figures of this match, each copied in one piece. The sheets arrive later than the rest;
 * until then, and if one cannot be loaded, a simple figure stands in.
 *
 * Glowing effects do not need another blend mode, which would split the draw call: `additive`
 * regions have the same place in the atlas, but texture coordinates shifted by `ADDITIVE`. The
 * shader of the battle (`createBattleShader`) recognises them and leaves out the opacity. With
 * premultiplied colours that only adds light.
 */
import {
  Container,
  Graphics,
  ImageSource,
  Rectangle,
  RenderTexture,
  Shader,
  Sprite,
  Texture,
  type Renderer,
} from 'pixi.js';
import {
  closePicture,
  decodePicture,
  fetchSheet,
  type Picture,
  type SheetKey,
} from './artLoader.ts';
import {
  CLIP_NAMES,
  VIEW_BACK,
  VIEW_FRONT,
  artOf,
  frameBox,
  rawFrames,
  type ClipId,
  type FrameBox,
  type RawFrame,
  type UnitArt,
} from './artManifest.ts';
import { drawCrown, drawStandIn, drawTeamRing, type FigureId, type Team } from './figures.ts';
import { NUMBER_CHARS, drawGlyph, glyphBox, type NumberFont } from './numberFont.ts';
import { planAtlas, type Size } from './packing.ts';
import type { QuadTexture } from './quads.ts';
import {
  createEffectTextures,
  destroyEffectTextures,
  quantizeResolution,
  type EffectTextures,
} from './textures.ts';

/** Shift of the texture coordinates that marks an additive picture. */
const ADDITIVE = 2;

/**
 * A picture in the atlas: the part of a Pixi texture that its particles read. A plain object,
 * because a match has far more than a thousand of them. It stays the same when the atlas is built
 * again.
 */
export class AtlasTexture implements QuadTexture {
  readonly orig = { width: 1, height: 1 };
  readonly trim = null;
  readonly uvs = { x0: 0, y0: 0, x1: 0, y1: 0, x2: 0, y2: 0, x3: 0, y3: 0 };
  additive: AtlasTexture | null = null;
}

/** A texture plus where the unit's ground point lies in it (fractions of its size). */
export interface AnchoredTexture {
  texture: AtlasTexture;
  anchorX: number;
  anchorY: number;
}

/** One picture of a rendered figure; the points are relative to the ground point, y downwards. */
export interface SpriteFrame extends AnchoredTexture {
  headX: number;
  headY: number;
  tipX: number;
  tipY: number;
}

/** The pictures of a figure in one team colour that are in the atlas. */
export interface UnitSheet {
  readonly art: UnitArt;
  /** By clip, then view. Empty lists for clips the figure does not have. */
  readonly frames: readonly (readonly (readonly SpriteFrame[])[])[];
}

/** Space around the drawing so that outlines are not cut off, in design units. */
const PAD = 3;
/** Free pixels between two pictures, so that they never bleed into each other. */
const GAP = 4;
const TEAMS: readonly Team[] = ['own', 'enemy'];
/** Every WebGL 2 device can do at least this. */
export const MAX_ATLAS = 4096;
/** Sheets that take longer than this to load no longer hold up the others. */
const PATIENCE_MS = 2500;
/** Sheets asked for within this time come with one build. */
const COLLECT_MS = 40;

/** All drawings of the atlas that belong to units, by key; the origin is the anchor. */
export const UNIT_DRAWINGS = new Map<string, (g: Graphics) => void>([['crown', drawCrown]]);
for (const team of TEAMS) {
  UNIT_DRAWINGS.set(`ring:${team}`, (g) => drawTeamRing(g, team));
  UNIT_DRAWINGS.set(`championRing:${team}`, (g) => drawTeamRing(g, team, true));
  UNIT_DRAWINGS.set(`standIn:${team}`, (g) => drawStandIn(g, team));
}

/** One small picture of the atlas while it is being built. */
interface Part {
  texture: AtlasTexture;
  /** Size in atlas pixels (may be fractional) and in the units of the sprites. */
  pxWidth: number;
  pxHeight: number;
  width: number;
  height: number;
  /** Draws the picture with its top left corner at (`x`, `y`) of the atlas. */
  place(stage: Container, x: number, y: number): void;
}

/** A sheet of a figure that is wanted in the atlas. */
interface SheetEntry {
  key: SheetKey;
  sheet: UnitSheet;
  /** Its pictures are in the present atlas. */
  loaded: boolean;
}

const VERTEX = `
attribute vec2 aVertex;
attribute vec2 aUV;
attribute vec4 aColor;
attribute vec2 aPosition;
attribute float aRotation;
uniform mat3 uTranslationMatrix;
uniform vec4 uColor;
varying vec2 vUV;
varying vec4 vColor;
varying float vOpaque;
void main(void) {
  float c = cos(aRotation);
  float s = sin(aRotation);
  vec2 v = vec2(aVertex.x * c - aVertex.y * s, aVertex.x * s + aVertex.y * c) + aPosition;
  gl_Position = vec4((uTranslationMatrix * vec3(v, 1.0)).xy, 0.0, 1.0);
  float additive = step(1.5, aUV.x);
  vUV = vec2(aUV.x - additive * ${ADDITIVE.toFixed(1)}, aUV.y);
  vOpaque = 1.0 - additive;
  vColor = vec4(aColor.rgb * aColor.a, aColor.a) * uColor;
}`;
const FRAGMENT = `
varying vec2 vUV;
varying vec4 vColor;
varying float vOpaque;
uniform sampler2D uTexture;
void main(void) {
  vec4 color = texture2D(uTexture, vUV) * vColor;
  gl_FragColor = vec4(color.rgb, color.a * vOpaque);
}`;

/**
 * The shader for the particles of the battle: Pixi's own plus the additive pictures. Null
 * without WebGL; glows are then simply not additive.
 */
export function createBattleShader(renderer: Renderer): Shader | null {
  if (!('gl' in renderer)) return null;
  // Pixi puts in the uniforms and the texture of the particle container.
  return Shader.from({
    gl: { vertex: VERTEX, fragment: FRAGMENT },
    resources: { uTexture: Texture.EMPTY.source, uniforms: {} },
  });
}

/** Points `t` to a rectangle (in pixels) of an atlas of `size`. */
function setRegion(
  t: AtlasTexture,
  size: Size,
  x: number,
  y: number,
  pxWidth: number,
  pxHeight: number,
  shift: number,
): void {
  const u = t.uvs;
  u.x0 = u.x3 = x / size.width + shift;
  u.x1 = u.x2 = (x + pxWidth) / size.width + shift;
  u.y0 = u.y1 = y / size.height;
  u.y2 = u.y3 = (y + pxHeight) / size.height;
}

function spriteFrame(box: FrameBox): SpriteFrame {
  const { width: w, height: h, left, top, headX, headY, tipX, tipY } = box;
  const texture = new AtlasTexture();
  texture.orig.width = w;
  texture.orig.height = h;
  texture.additive = new AtlasTexture();
  texture.additive.orig.width = w;
  texture.additive.orig.height = h;
  return { texture, anchorX: -left / w, anchorY: -top / h, headX, headY, tipX, tipY };
}

function unitSheet(art: UnitArt): UnitSheet {
  return {
    art,
    frames: CLIP_NAMES.map((_, clip) =>
      [VIEW_FRONT, VIEW_BACK].map((view) =>
        rawFrames(art.raw, clip as ClipId, view as 0 | 1).map((f) =>
          spriteFrame(frameBox(art.raw, f)),
        ),
      ),
    ),
  };
}

const wait = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms));

export class SpriteAtlas {
  /** The whole atlas; its source is replaced when the atlas is built again. */
  readonly sheet = new Texture({ source: Texture.EMPTY.source });
  /** Textures of the effects, status overlays and bars. */
  readonly fx: EffectTextures<AtlasTexture>;
  /** Counts rebuilds; views compare it to know when to fetch sizes and anchors again. */
  generation = 0;
  /** Resolves when no sheet is being loaded any more (for the harnesses). */
  settled: Promise<void> = Promise.resolve();

  private readonly renderer: Renderer;
  /** Pictures of the effects that the next `build` takes in; it frees them afterwards. */
  private rawFx: EffectTextures<Texture> | null;
  private readonly font: NumberFont;
  private readonly figures = new Map<string, AnchoredTexture>();
  private readonly glyphs = new Map<string, AnchoredTexture>();
  private readonly sheets = new Map<string, SheetEntry>();
  private resolution = 0;
  private fontScale = 0;
  /** Atlas pixels per pixel of the figure sheets; never more than 1. */
  private sheetScale = 1;
  /** What the present atlas was built from. */
  private content = '';
  private target: RenderTexture | null = null;
  /** Former atlases: Pixi still holds on to the last one until the new one has been drawn. */
  private retired: RenderTexture[] = [];
  private retiredFrames = 0;
  private loading = false;
  /** The atlas no longer fits what is wanted: other scale, more sheets, or its content is lost. */
  private stale = false;
  private destroyed = false;

  constructor(renderer: Renderer, font: NumberFont) {
    this.renderer = renderer;
    this.font = font;
    this.rawFx = createEffectTextures();
    const fx: Partial<Record<keyof EffectTextures, AtlasTexture>> = {};
    for (const key of Object.keys(this.rawFx) as (keyof EffectTextures)[]) {
      fx[key] = new AtlasTexture();
    }
    this.fx = fx as EffectTextures<AtlasTexture>;
    for (const key of UNIT_DRAWINGS.keys()) {
      this.figures.set(key, { texture: new AtlasTexture(), anchorX: 0, anchorY: 0 });
    }
    for (const char of NUMBER_CHARS) {
      this.glyphs.set(char, { texture: new AtlasTexture(), anchorX: 0, anchorY: 0 });
    }
  }

  /**
   * Device pixels that are displayed per design unit of the drawings, per font pixel of the
   * numbers and per pixel of the figure sheets. Builds the atlas if it does not fit yet.
   */
  setScale(pxPerUnit: number, pxPerFontPixel: number, pxPerSheetPixel: number): void {
    const resolution = quantizeResolution(pxPerUnit);
    const fontScale = quantizeResolution(pxPerFontPixel);
    const sheetScale = Math.min(1, quantizeResolution(pxPerSheetPixel));
    if (
      resolution === this.resolution &&
      fontScale === this.fontScale &&
      sheetScale === this.sheetScale
    ) {
      return;
    }
    this.resolution = resolution;
    this.fontScale = fontScale;
    this.sheetScale = sheetScale;
    // With sheets in it the old atlas stays in use until they are decoded again.
    if (this.sheets.size === 0) this.build();
    else {
      if (this.target === null) this.build();
      this.reload();
    }
  }

  /** The simple figure for units whose pictures are not there. */
  standIn(team: Team): AnchoredTexture {
    return this.figures.get(`standIn:${team}`) as AnchoredTexture;
  }

  /** The rendered pictures of a figure if they are in the atlas; otherwise `standIn` takes its place. */
  unit(id: FigureId, team: Team): UnitSheet | null {
    const entry = this.sheets.get(`${id}:${team}`);
    return entry?.loaded === true ? entry.sheet : null;
  }

  ring(team: Team, champion = false): AnchoredTexture {
    return this.figures.get(`${champion ? 'championRing' : 'ring'}:${team}`) as AnchoredTexture;
  }

  /** The crown over a champion; the anchor is the middle of its base. */
  crown(): AnchoredTexture {
    return this.figures.get('crown') as AnchoredTexture;
  }

  /** The picture of a digit or sign, anchored at its place on the middle line of the text. */
  glyph(char: string): AnchoredTexture | undefined {
    return this.glyphs.get(char);
  }

  // ---- figure sheets ------------------------------------------------------------------

  /** Takes in the sheets of these figures as soon as they are loaded. */
  want(keys: readonly SheetKey[]): void {
    let added = false;
    for (const key of keys) {
      const name = `${key.figure}:${key.team}`;
      const art = artOf(key.figure);
      if (art === null || this.sheets.has(name)) continue;
      this.sheets.set(name, { key, sheet: unitSheet(art), loaded: false });
      added = true;
    }
    if (added) this.reload();
  }

  /** Builds the atlas again with all sheets that can be loaded, once they are there. */
  private reload(): void {
    this.stale = true;
    if (this.loading || this.destroyed) return;
    this.loading = true;
    this.settled = this.load()
      .catch((error: unknown) => console.warn('Figures could not be loaded', error))
      .then(() => {
        this.loading = false;
      });
  }

  private async load(): Promise<void> {
    while (this.stale && !this.destroyed) {
      await wait(COLLECT_MS);
      this.stale = false;
      const entries = [...this.sheets.values()];
      const files = new Map<SheetEntry, Blob | null>();
      const all = Promise.all(
        entries.map(async (entry) => files.set(entry, await fetchSheet(entry.key))),
      );
      await Promise.race([all, wait(PATIENCE_MS)]);
      // Counted before building: a sheet that arrives meanwhile is not in this build.
      const complete = files.size === entries.length;
      await this.buildWith(files);
      if (complete) continue;
      await all;
      await this.buildWith(files);
    }
  }

  private async buildWith(files: ReadonlyMap<SheetEntry, Blob | null>): Promise<void> {
    const pictures = new Map<SheetEntry, Picture>();
    await Promise.all(
      [...files].map(async ([entry, blob]) => {
        const picture = blob === null ? null : await decodePicture(blob);
        if (picture !== null) pictures.set(entry, picture);
      }),
    );
    // Nothing new, e.g. because no sheet could be loaded: the present atlas stays.
    if (!this.destroyed && this.contentKey(pictures) !== this.content) this.build(pictures);
    for (const picture of pictures.values()) closePicture(picture);
  }

  // ---- building -----------------------------------------------------------------------

  /** Draws the atlas again after the graphics context was lost. */
  rebuild(): void {
    this.build();
    if (this.sheets.size > 0) this.reload();
  }

  private contentKey(pictures: ReadonlyMap<SheetEntry, Picture>): string {
    const names = [...pictures.keys()].map(({ key }) => `${key.figure}:${key.team}`).sort();
    return [this.resolution, this.fontScale, this.sheetScale, ...names].join();
  }

  /** Draws the whole atlas (again), with the given sheets of figures. */
  private build(pictures: ReadonlyMap<SheetEntry, Picture> = new Map()): void {
    this.content = this.contentKey(pictures);
    for (const entry of this.sheets.values()) entry.loaded = pictures.has(entry);
    const parts: Part[] = [];
    const garbage: Texture[] = [];
    for (const [key, entry] of this.figures) {
      const g = new Graphics();
      UNIT_DRAWINGS.get(key)?.(g);
      parts.push(this.figurePart(g, entry));
    }
    for (const [char, entry] of this.glyphs) {
      const canvas = drawGlyph(this.font, char, this.fontScale);
      const box = glyphBox(this.font, char);
      entry.anchorX = -box.x / box.width;
      entry.anchorY = -box.y / box.height;
      const raw = Texture.from(canvas);
      garbage.push(raw);
      parts.push(
        this.spritePart(raw, entry.texture, box.width, box.height, [
          box.width * this.fontScale,
          box.height * this.fontScale,
        ]),
      );
    }
    // Created again for every build: a lost graphics context takes some of them with it.
    const rawFx = this.rawFx ?? createEffectTextures();
    this.rawFx = null;
    for (const key of Object.keys(rawFx) as (keyof EffectTextures)[]) {
      const raw = rawFx[key];
      parts.push(this.spritePart(raw, this.fx[key], raw.width, raw.height));
    }
    this.render(parts, [...pictures]);
    for (const t of garbage) t.destroy(true);
    destroyEffectTextures(rawFx);
    this.generation++;
  }

  private figurePart(g: Graphics, entry: AnchoredTexture): Part {
    const res = this.resolution;
    const b = g.getLocalBounds();
    const left = Math.floor(b.x - PAD);
    const top = Math.floor(b.y - PAD);
    const width = Math.ceil(b.width + 2 * PAD);
    const height = Math.ceil(b.height + 2 * PAD);
    entry.anchorX = -left / width;
    entry.anchorY = -top / height;
    return {
      texture: entry.texture,
      width,
      height,
      pxWidth: width * res,
      pxHeight: height * res,
      place(stage, x, y) {
        g.scale.set(res);
        g.position.set(x - left * res, y - top * res);
        stage.addChild(g);
      },
    };
  }

  /** A finished texture, copied pixel by pixel; its edge pixels are repeated once around it. */
  private spritePart(
    raw: Texture,
    texture: AtlasTexture,
    width: number,
    height: number,
    [pxWidth, pxHeight] = [raw.source.pixelWidth, raw.source.pixelHeight],
  ): Part {
    const w = raw.source.pixelWidth;
    const h = raw.source.pixelHeight;
    const res = raw.source.resolution;
    return {
      texture,
      width,
      height,
      pxWidth,
      pxHeight,
      place(stage, x, y) {
        const strip = (fx: number, fy: number, fw: number, fh: number, dx: number, dy: number) => {
          const frame = new Rectangle(fx / res, fy / res, fw / res, fh / res);
          const s = new Sprite(new Texture({ source: raw.source, frame }));
          s.scale.set(res);
          s.position.set(x + dx, y + dy);
          stage.addChild(s);
        };
        strip(0, 0, w, h, 0, 0);
        strip(0, 0, 1, h, -1, 0);
        strip(w - 1, 0, 1, h, w, 0);
        strip(0, 0, w, 1, 0, -1);
        strip(0, h - 1, w, 1, 0, h);
      },
    };
  }

  private render(parts: Part[], sheets: [SheetEntry, Picture][]): void {
    const plan = planAtlas(
      parts.map((p) => ({ width: p.pxWidth, height: p.pxHeight })),
      sheets.map(([entry]) => {
        const [width, height] = entry.sheet.art.raw.size;
        return { width, height };
      }),
      this.sheetScale,
      GAP,
      MAX_ATLAS,
    );
    const { block } = plan;
    const stage = new Container();
    parts.forEach((part, i) => {
      const at = block.places[i] as { x: number; y: number };
      part.place(stage, at.x, at.y);
    });
    // The drawings are drawn smoothly first and then copied: the memory-hungry multisample
    // buffer is only as big as their block and is freed right away.
    const smooth = RenderTexture.create({
      width: block.width,
      height: block.height,
      resolution: 1,
      antialias: true,
    });
    this.renderer.render({ container: stage, target: smooth, clearColor: [0, 0, 0, 0] });

    const target = RenderTexture.create({ width: plan.width, height: plan.height, resolution: 1 });
    const copies = new Container();
    copies.addChild(new Sprite(smooth));
    const scale = plan.sheetScale;
    const uploads = sheets.map(([, picture], i) => {
      const at = plan.sheets[i] as { x: number; y: number };
      const texture = new Texture({ source: new ImageSource({ resource: picture }) });
      const s = new Sprite(texture);
      s.scale.set(scale);
      s.position.set(at.x, at.y);
      copies.addChild(s);
      return texture;
    });
    this.renderer.render({ container: copies, target, clearColor: [0, 0, 0, 0] });

    this.sheet.source = target.source;
    this.sheet.update();
    const shift = 'gl' in this.renderer ? ADDITIVE : 0;
    const region = (t: AtlasTexture, x: number, y: number, w: number, h: number): void => {
      t.additive ??= new AtlasTexture();
      t.additive.orig.width = t.orig.width;
      t.additive.orig.height = t.orig.height;
      setRegion(t, plan, x, y, w, h, 0);
      setRegion(t.additive, plan, x, y, w, h, shift);
    };
    parts.forEach((part, i) => {
      const at = block.places[i] as { x: number; y: number };
      part.texture.orig.width = part.width;
      part.texture.orig.height = part.height;
      region(part.texture, at.x, at.y, part.pxWidth, part.pxHeight);
    });
    sheets.forEach(([entry], i) => {
      const at = plan.sheets[i] as { x: number; y: number };
      const { art, frames } = entry.sheet;
      frames.forEach((views, clip) =>
        views.forEach((list, view) =>
          list.forEach((frame, n) => {
            const raw = rawFrames(art.raw, clip as ClipId, view as 0 | 1)[n] as RawFrame;
            const [x, y, w, h] = raw;
            region(frame.texture, at.x + x * scale, at.y + y * scale, w * scale, h * scale);
          }),
        ),
      );
    });

    stage.destroy({ children: true });
    copies.destroy({ children: true });
    for (const t of uploads) t.destroy(true);
    smooth.destroy(true);
    if (this.target !== null) this.retired.push(this.target);
    this.retiredFrames = 0;
    this.target = target;
  }

  /** To be called before every frame; frees former atlases once the new one is in use. */
  sweep(): void {
    if (this.retired.length === 0 || this.retiredFrames++ === 0) return;
    for (const t of this.retired) t.destroy(true);
    this.retired = [];
  }

  /** To be called after the renderer is gone. */
  destroy(): void {
    this.destroyed = true;
    for (const t of this.retired) t.destroy(true);
    this.retired = [];
    if (this.rawFx !== null) destroyEffectTextures(this.rawFx);
    this.rawFx = null;
    this.target?.destroy(true);
    this.target = null;
  }
}
