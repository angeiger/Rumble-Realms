/**
 * The backdrop as one finished picture. Its drawing consists of thousands of small shapes that
 * never change, so they are drawn once per layout and not in every frame.
 */
import { Graphics, Rectangle, RenderTexture, Sprite, Texture, type Renderer } from 'pixi.js';
import { arenaTheme } from './arenaThemes.ts';
import { drawBackdrop } from './backdrop.ts';
import type { FieldLayout } from './layout.ts';
import type { PlayerIndex } from '@rumble-realms/engine';

/** The picture reaches this many cells beyond the canvas, for the screen shake. */
const MARGIN_CELLS = 1;
/** Every WebGL 2 device can do at least this. */
const MAX_TEXTURE = 4096;

/** Draws the backdrop for `layout` and shows it in `sprite`, replacing its former picture. */
export function bakeBackdrop(
  sprite: Sprite,
  renderer: Renderer,
  layout: FieldLayout,
  me: PlayerIndex,
  arena: number,
): void {
  const margin = Math.ceil(layout.cell * MARGIN_CELLS);
  const { width, height } = renderer.screen;
  const w = Math.ceil(width) + 2 * margin;
  const h = Math.ceil(height) + 2 * margin;
  const resolution = Math.min(renderer.resolution, MAX_TEXTURE / Math.max(w, h));
  const g = new Graphics();
  drawBackdrop(g, layout, me, arena);
  const smooth = renderer.generateTexture({
    target: g,
    frame: new Rectangle(-margin, -margin, w, h),
    resolution,
    antialias: true,
    clearColor: arenaTheme(arena).canvas,
  });
  g.destroy();
  // Copied into a plain texture, so that the big multisample buffer is freed again.
  const texture = RenderTexture.create({ width: w, height: h, resolution });
  const copy = new Sprite(smooth);
  renderer.render({ container: copy, target: texture });
  copy.destroy();
  smooth.destroy(true);

  const old = sprite.texture;
  sprite.texture = texture;
  sprite.position.set(-margin, -margin);
  if (old !== Texture.EMPTY) old.destroy(true);
}
