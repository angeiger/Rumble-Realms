/**
 * The one texture atlas of the battle (SPEC 15): all figures, team rings, effect textures and
 * digits of the floating numbers in a single texture, so that everything that moves is drawn
 * with one draw call. Built at the resolution the screen needs, and again when that changes.
 *
 * Every picture is in the atlas twice. The second copy has its colours but no opacity: with
 * premultiplied colours, drawing it the normal way only adds light. So glowing effects do not
 * need another blend mode, which would split the draw call.
 */
import {
  Container,
  Graphics,
  Mesh,
  MeshGeometry,
  Rectangle,
  RenderTexture,
  Shader,
  Sprite,
  Texture,
  type Renderer,
} from 'pixi.js';
import {
  FIGURE_IDS,
  drawCrown,
  drawFigure,
  drawTeamRing,
  type FigureId,
  type Team,
} from './figures.ts';
import { NUMBER_CHARS, drawGlyph, glyphBox, type NumberFont } from './numberFont.ts';
import { packShelves, type Size } from './packing.ts';
import type { QuadTexture } from './quads.ts';
import {
  createEffectTextures,
  destroyEffectTextures,
  quantizeResolution,
  type EffectTextures,
} from './textures.ts';

/** A picture in the atlas. The object stays the same when the atlas is built again. */
export class AtlasTexture extends Texture implements QuadTexture {
  additive: AtlasTexture | null = null;
}

/** A texture plus where the unit's ground point lies in it (fractions of its size). */
export interface AnchoredTexture {
  texture: AtlasTexture;
  anchorX: number;
  anchorY: number;
}

/** Space around the drawing so that outlines are not cut off, in design units. */
const PAD = 3;
/** Free pixels between two pictures, so that they never bleed into each other. */
const GAP = 4;
const TEAMS: readonly Team[] = ['own', 'enemy'];

/** All drawings of the atlas that belong to units, by key; the origin is the anchor. */
export const UNIT_DRAWINGS = new Map<string, (g: Graphics) => void>([['crown', drawCrown]]);
for (const team of TEAMS) {
  UNIT_DRAWINGS.set(`ring:${team}`, (g) => drawTeamRing(g, team));
  UNIT_DRAWINGS.set(`championRing:${team}`, (g) => drawTeamRing(g, team, true));
  for (const id of FIGURE_IDS) UNIT_DRAWINGS.set(`${id}:${team}`, (g) => drawFigure(g, id, team));
}
const MAX_SIZE = 4096;

/** One picture of the atlas while it is being built. */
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

const COPY_VERTEX = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;
const COPY_FRAGMENT = `
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uTexture;
void main() {
  finalColor = vec4(texture(uTexture, vUV).rgb, 0.0);
}`;

function emptyTexture(): AtlasTexture {
  return new AtlasTexture({
    source: Texture.EMPTY.source,
    frame: new Rectangle(0, 0, 1, 1),
    orig: new Rectangle(0, 0, 1, 1),
  });
}

function setRegion(
  t: AtlasTexture,
  sheet: Texture,
  x: number,
  y: number,
  part: Pick<Part, 'pxWidth' | 'pxHeight' | 'width' | 'height'>,
): void {
  t.source = sheet.source;
  t.frame.x = x;
  t.frame.y = y;
  t.frame.width = part.pxWidth;
  t.frame.height = part.pxHeight;
  t.orig.width = part.width;
  t.orig.height = part.height;
  t.updateUvs();
}

export class SpriteAtlas {
  /** The whole atlas; its source is replaced when the atlas is built again. */
  readonly sheet = new Texture({ source: Texture.EMPTY.source });
  /** Textures of the effects, status overlays and bars. */
  readonly fx: EffectTextures<AtlasTexture>;
  /** Counts rebuilds; views compare it to know when to fetch sizes and anchors again. */
  generation = 0;

  private readonly renderer: Renderer;
  /** Pictures of the effects that the next `build` takes in; it frees them afterwards. */
  private rawFx: EffectTextures<Texture> | null;
  private readonly font: NumberFont;
  private readonly figures = new Map<string, AnchoredTexture>();
  private readonly glyphs = new Map<string, AnchoredTexture>();
  private resolution = 0;
  private fontScale = 0;
  private target: RenderTexture | null = null;
  /** Former atlases: Pixi still holds on to the last one until the new one has been drawn. */
  private retired: RenderTexture[] = [];
  private retiredFrames = 0;

  constructor(renderer: Renderer, font: NumberFont) {
    this.renderer = renderer;
    this.font = font;
    this.rawFx = createEffectTextures(renderer);
    const fx: Partial<Record<keyof EffectTextures, AtlasTexture>> = {};
    for (const key of Object.keys(this.rawFx) as (keyof EffectTextures)[]) fx[key] = emptyTexture();
    this.fx = fx as EffectTextures<AtlasTexture>;
    for (const key of UNIT_DRAWINGS.keys()) {
      this.figures.set(key, { texture: emptyTexture(), anchorX: 0, anchorY: 0 });
    }
    for (const char of NUMBER_CHARS) {
      this.glyphs.set(char, { texture: emptyTexture(), anchorX: 0, anchorY: 0 });
    }
  }

  /**
   * Device pixels per design unit that figures and per font pixel that numbers are displayed
   * with. Builds the atlas if it does not fit yet.
   */
  setScale(pxPerUnit: number, pxPerFontPixel: number): void {
    const resolution = quantizeResolution(pxPerUnit);
    const fontScale = quantizeResolution(pxPerFontPixel);
    if (resolution === this.resolution && fontScale === this.fontScale) return;
    this.resolution = resolution;
    this.fontScale = fontScale;
    this.build();
  }

  figure(id: FigureId, team: Team): AnchoredTexture {
    return this.figures.get(`${id}:${team}`) as AnchoredTexture;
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

  /** Draws the whole atlas (again), e.g. after the graphics context was lost. */
  build(): void {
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
    const rawFx = this.rawFx ?? createEffectTextures(this.renderer);
    this.rawFx = null;
    for (const key of Object.keys(rawFx) as (keyof EffectTextures)[]) {
      const raw = rawFx[key];
      parts.push(this.spritePart(raw, this.fx[key], raw.width, raw.height));
    }
    this.render(parts);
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

  private render(parts: Part[]): void {
    const sizes: Size[] = parts.map((p) => ({ width: p.pxWidth, height: p.pxHeight }));
    const sheet = packShelves(sizes, GAP, MAX_SIZE);
    const stage = new Container();
    parts.forEach((part, i) => {
      const at = sheet.places[i] as { x: number; y: number };
      part.place(stage, at.x, at.y);
    });
    // Drawn smoothly once, then copied into a plain texture: the memory-hungry multisample
    // buffer is freed right away.
    const { width, height } = sheet;
    const smooth = RenderTexture.create({ width, height, resolution: 1, antialias: true });
    this.renderer.render({ container: stage, target: smooth, clearColor: [0, 0, 0, 0] });

    const target = RenderTexture.create({ width, height: height * 2, resolution: 1 });
    const copies = new Container();
    copies.addChild(new Sprite(smooth));
    // Only WebGL can draw the copy without opacity; elsewhere glows are simply not additive.
    const gl = 'gl' in this.renderer;
    let shader: Shader | null = null;
    if (gl) {
      shader = Shader.from({
        gl: { vertex: COPY_VERTEX, fragment: COPY_FRAGMENT },
        resources: { uTexture: smooth.source },
      });
      const geometry = new MeshGeometry({
        positions: new Float32Array([0, 0, width, 0, width, height, 0, height]),
        uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      });
      const mesh = new Mesh({ geometry, shader });
      mesh.position.set(0, height);
      copies.addChild(mesh);
    }
    this.renderer.render({ container: copies, target, clearColor: [0, 0, 0, 0] });

    this.sheet.source = target.source;
    this.sheet.update();
    parts.forEach((part, i) => {
      const at = sheet.places[i] as { x: number; y: number };
      setRegion(part.texture, target, at.x, at.y, part);
      part.texture.additive ??= emptyTexture();
      setRegion(part.texture.additive, target, at.x, at.y + (gl ? height : 0), part);
    });

    stage.destroy({ children: true });
    copies.destroy({ children: true });
    shader?.destroy();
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
    for (const t of this.retired) t.destroy(true);
    this.retired = [];
    if (this.rawFx !== null) destroyEffectTextures(this.rawFx);
    this.rawFx = null;
    this.target?.destroy(true);
    this.target = null;
  }
}
