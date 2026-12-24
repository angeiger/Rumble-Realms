/**
 * The backdrop of the title screen: a small version of the plate the battle shows, or for an
 * arena without one the same drawing (`drawBackdrop`), drawn once into a picture. Nothing stays behind: the renderer is destroyed again, so the battle
 * later has the graphics card to itself and the title screen holds only an image.
 */
import { Application, Graphics } from 'pixi.js';
import { arenaTheme } from './arenaThemes.ts';
import { cachedArt } from './artCache.ts';
import { plateOf, plateUrl, type ArenaPlate } from './artManifest.ts';
import { drawBackdrop } from './backdrop.ts';
import { DESTROY_RENDERER } from './destroy.ts';
import { computeLayout } from './layout.ts';
import { plateBox } from './plates.ts';

/** A picture for the background of the title screen. */
export interface TitleArt {
  url: string;
  /** CSS position and size of the picture; it covers the screen by itself without them. */
  fit?: string;
  /** CSS colour around the picture. */
  color?: string;
}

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

function drawn(width: number, height: number, arena: number): Promise<string | null> {
  const key = `${arena}:${Math.round(width)}x${Math.round(height)}`;
  let hit = cache.get(key);
  if (hit === undefined) {
    hit = draw(width, height, arena);
    cache.set(key, hit);
  }
  return hit;
}

/** Object URLs of the small plates, kept until the page is closed. */
const plates = new Map<string, Promise<string | null>>();

async function loadPlate(file: string): Promise<string | null> {
  const blob = await cachedArt(plateUrl(file));
  if (blob === null) {
    plates.delete(file);
    return null;
  }
  const url = URL.createObjectURL(blob);
  // Decoded in advance, so that it does not appear in parts.
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => undefined);
  return url;
}

/** Position and size of a plate that shows the field where the battle would show it. */
export function plateFit(plate: ArenaPlate, width: number, height: number): string {
  const box = plateBox(plate, computeLayout(width, height));
  const px = (value: number): string => `${Math.round(value * 10) / 10}px`;
  return `${px(box.left)} ${px(box.top)} / ${px(box.width)} ${px(box.height)}`;
}

/** The backdrop picture of `arena` for a screen of this size, or null if there is none. */
export async function titleBackdrop(
  width: number,
  height: number,
  arena: number,
): Promise<TitleArt | null> {
  const plate = plateOf(arenaTheme(arena).kind);
  if (plate !== null) {
    let picture = plates.get(plate.title);
    if (picture === undefined) {
      picture = loadPlate(plate.title);
      plates.set(plate.title, picture);
    }
    const url = await picture;
    if (url !== null) return { url, fit: plateFit(plate, width, height), color: plate.canvas };
  }
  const url = await drawn(width, height, arena);
  return url === null ? null : { url };
}
