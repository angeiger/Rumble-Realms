/**
 * The backdrop of the battle: the rendered plate of the arena, laid under the field so that both
 * grids match. An arena without a plate (or whose plate cannot be loaded) is drawn: thousands of
 * small shapes that never change, so they are drawn once per layout into one picture.
 */
import {
  Graphics,
  ImageSource,
  Rectangle,
  RenderTexture,
  Sprite,
  Texture,
  type Renderer,
} from 'pixi.js';
import type { PlayerIndex } from '@rumble-realms/engine';
import { arenaTheme } from './arenaThemes.ts';
import { cachedArt } from './artCache.ts';
import { closePicture, decodePicture, type Picture } from './artLoader.ts';
import { plateOf, plateUrl } from './artManifest.ts';
import { drawBackdrop } from './backdrop.ts';
import type { FieldLayout } from './layout.ts';
import { hexColor, plateBox } from './plates.ts';

/** The drawn picture reaches this many cells beyond the canvas, for the screen shake. */
const MARGIN_CELLS = 1;
/** Every WebGL 2 device can do at least this. */
const MAX_TEXTURE = 4096;
/** The drawing only appears if the plate takes longer than this. */
const PATIENCE_MS = 1200;

async function loadPlate(file: string): Promise<Picture | null> {
  const blob = await cachedArt(plateUrl(file));
  return blob === null ? null : decodePicture(blob);
}

export class Backdrop {
  readonly sprite = new Sprite();
  private readonly renderer: Renderer;
  private layout: FieldLayout | null = null;
  private me: PlayerIndex = 0;
  private arena = 1;
  /** File of the plate that is wanted, shown (or being loaded), and its texture once it is there. */
  private file: string | null = null;
  private plate: Texture | null = null;
  private picture: Picture | null = null;
  /** The present drawing, if there is one. */
  private drawing: Texture | null = null;
  private destroyed = false;

  constructor(renderer: Renderer) {
    this.renderer = renderer;
  }

  /** Shows the backdrop for this layout; also after the graphics context was lost. */
  show(layout: FieldLayout, me: PlayerIndex, arena: number): void {
    this.layout = layout;
    this.me = me;
    this.arena = arena;
    const plate = plateOf(arenaTheme(arena).kind);
    this.renderer.background.color =
      plate === null ? arenaTheme(arena).canvas : hexColor(plate.canvas);
    const file = plate?.file ?? null;
    if (file !== this.file) {
      this.file = file;
      this.dropPlate();
      if (file !== null) {
        this.dropDrawing();
        void this.load(file);
      }
    }
    if (file === null) this.draw();
    else if (this.plate !== null) this.place();
    else if (this.drawing !== null) this.draw();
  }

  private async load(file: string): Promise<void> {
    const standIn = window.setTimeout(() => {
      if (this.wants(file)) this.draw();
    }, PATIENCE_MS);
    const picture = await loadPlate(file);
    window.clearTimeout(standIn);
    if (!this.wants(file)) {
      if (picture !== null) closePicture(picture);
      return;
    }
    if (picture === null) {
      this.draw();
      return;
    }
    this.picture = picture;
    this.plate = new Texture({
      source: new ImageSource({
        resource: picture,
        // Smaller copies for screens with few pixels; the full picture whenever it is near enough.
        autoGenerateMipmaps: true,
        mipmapFilter: 'nearest',
      }),
    });
    this.dropDrawing();
    this.place();
  }

  private wants(file: string): boolean {
    return !this.destroyed && this.file === file && this.plate === null;
  }

  private place(): void {
    const plate = plateOf(arenaTheme(this.arena).kind);
    if (this.plate === null || this.layout === null || plate === null) return;
    const box = plateBox(plate, this.layout);
    const { sprite } = this;
    sprite.texture = this.plate;
    sprite.position.set(box.left, box.top);
    sprite.setSize(box.width, box.height);
  }

  /** Draws the old backdrop into a picture that is a bit bigger than the canvas. */
  private draw(): void {
    const { renderer, layout } = this;
    if (layout === null) return;
    const margin = Math.ceil(layout.cell * MARGIN_CELLS);
    const { width, height } = renderer.screen;
    const w = Math.ceil(width) + 2 * margin;
    const h = Math.ceil(height) + 2 * margin;
    const resolution = Math.min(renderer.resolution, MAX_TEXTURE / Math.max(w, h));
    const g = new Graphics();
    drawBackdrop(g, layout, this.me, this.arena);
    const smooth = renderer.generateTexture({
      target: g,
      frame: new Rectangle(-margin, -margin, w, h),
      resolution,
      antialias: true,
      clearColor: arenaTheme(this.arena).canvas,
    });
    g.destroy();
    // Copied into a plain texture, so that the big multisample buffer is freed again.
    const texture = RenderTexture.create({ width: w, height: h, resolution });
    const copy = new Sprite(smooth);
    renderer.render({ container: copy, target: texture });
    copy.destroy();
    smooth.destroy(true);

    this.dropDrawing();
    this.drawing = texture;
    this.sprite.texture = texture;
    this.sprite.scale.set(1);
    this.sprite.position.set(-margin, -margin);
  }

  private dropDrawing(): void {
    if (this.drawing === null) return;
    this.sprite.texture = Texture.EMPTY;
    this.drawing.destroy(true);
    this.drawing = null;
  }

  private dropPlate(): void {
    if (this.plate !== null) {
      this.sprite.texture = Texture.EMPTY;
      this.plate.destroy(true);
      this.plate = null;
    }
    if (this.picture !== null) closePicture(this.picture);
    this.picture = null;
  }

  /** To be called after the renderer is gone. */
  destroy(): void {
    this.destroyed = true;
    this.plate?.destroy(true);
    this.plate = null;
    if (this.picture !== null) closePicture(this.picture);
    this.picture = null;
    this.drawing?.destroy(true);
    this.drawing = null;
  }
}
