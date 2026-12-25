/**
 * The backdrop of the title screen: a small version of the plate the battle shows. Without it the
 * title screen keeps its colour gradient.
 */
import { arenaTheme } from './arenaThemes.ts';
import { cachedArt } from './artCache.ts';
import { plateOf, plateUrl, type ArenaPlate } from './artManifest.ts';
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
  if (plate === null) return null;
  let picture = plates.get(plate.title);
  if (picture === undefined) {
    picture = loadPlate(plate.title);
    plates.set(plate.title, picture);
  }
  const url = await picture;
  return url === null ? null : { url, fit: plateFit(plate, width, height), color: plate.canvas };
}
