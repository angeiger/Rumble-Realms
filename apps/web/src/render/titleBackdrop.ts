/**
 * The backdrop of the title screen: the same drawing the battle shows (`drawBackdrop`), drawn
 * once into a picture. Nothing stays behind: the renderer is destroyed again, so the battle
 * later has the graphics card to itself and the title screen holds only an image.
 */
import { Application, Graphics } from 'pixi.js';
import { arenaTheme } from './arenaThemes.ts';
import { drawBackdrop } from './backdrop.ts';
import { DESTROY_RENDERER } from './destroy.ts';
import { computeLayout } from './layout.ts';

/** Pictures drawn so far: one per arena and size, kept until the page is closed. */
const cache = new Map<string, Promise<string | null>>();

/** Most pixels per side of the picture (it is only a backdrop behind texts). */
const MAX_SIDE = 1024;

function draw(width: number, height: number, arena: number): Promise<string | null> {
  return (async () => {
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const app = new Application();
    try {
      await app.init({
        width: w,
        height: h,
        resolution: 1,
        antialias: false,
        autoStart: false,
        background: arenaTheme(arena).canvas,
      });
      const g = new Graphics();
      drawBackdrop(g, computeLayout(w, h), 0, arena);
      app.stage.addChild(g);
      app.render();
      const canvas = app.renderer.extract.canvas({ target: app.stage });
      const blob = await new Promise<Blob | null>((resolve) => {
        if (canvas.toBlob === undefined) resolve(null);
        else canvas.toBlob(resolve, 'image/jpeg', 0.85);
      });
      return blob === null ? null : URL.createObjectURL(blob);
    } catch {
      // No WebGL or no memory: the title screen keeps its colour gradient.
      return null;
    } finally {
      try {
        app.destroy(DESTROY_RENDERER, { children: true });
      } catch {
        // Already gone.
      }
    }
  })();
}

/** Object URL of the backdrop picture of `arena` for this size, or null if it cannot be drawn. */
export function titleBackdropUrl(
  width: number,
  height: number,
  arena: number,
): Promise<string | null> {
  const key = `${arena}:${Math.round(width)}x${Math.round(height)}`;
  let hit = cache.get(key);
  if (hit === undefined) {
    hit = draw(width, height, arena);
    cache.set(key, hit);
  }
  return hit;
}
