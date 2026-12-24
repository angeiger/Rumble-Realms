/**
 * Textures of the battle effects, drawn once (SPEC 15: sprites instead of per-frame Graphics).
 * They are only the raw material: the texture atlas (atlas.ts) takes in every entry of
 * `EffectTextures`, and the battle draws from there. The pictures themselves are in effectArt.ts.
 */
import { Texture } from 'pixi.js';
import { AMBIENT_STILLS } from './ambientArt.ts';
import {
  ANIMATIONS,
  FRAMES,
  STILLS as EFFECT_STILLS,
  type Drawing,
  type FrameName,
} from './effectArt.ts';
import type { QuadTexture } from './quads.ts';

/** Textures never get smaller than this many pixels per design unit. */
const MIN_RES = 0.5;
const RES_STEP = 0.25;

/** Rounds up to a multiple of `RES_STEP`, so that small size changes reuse the textures. */
export function quantizeResolution(pxPerUnit: number): number {
  return Math.max(MIN_RES, Math.ceil(pxPerUnit / RES_STEP) * RES_STEP);
}

/** Pictures that stand alone: those of the effects and of the life around the field. */
const STILLS = { ...EFFECT_STILLS, ...AMBIENT_STILLS };
type StillName = keyof typeof STILLS;

/** The numbers of the pictures of an animation, by how many it has. */
interface Numbers {
  2: 0 | 1;
  3: 0 | 1 | 2;
  4: 0 | 1 | 2 | 3;
  6: 0 | 1 | 2 | 3 | 4 | 5;
  7: 0 | 1 | 2 | 3 | 4 | 5 | 6;
}
type FrameKeys = { [K in FrameName]: `${K}${Numbers[(typeof FRAMES)[K]]}` }[FrameName];

/** Every picture by name; those of an animation have their number behind it (`blast0`). */
export type EffectTextures<T = QuadTexture> = Record<StillName | FrameKeys, T>;

function frameKey(name: FrameName, i: number): FrameKeys {
  return `${name}${i}` as FrameKeys;
}

/** The names of all pictures. */
export const EFFECT_KEYS: readonly (keyof EffectTextures)[] = [
  ...(Object.keys(STILLS) as StillName[]),
  ...(Object.keys(FRAMES) as FrameName[]).flatMap((name) =>
    Array.from({ length: FRAMES[name] }, (_, i) => frameKey(name, i)),
  ),
];

/** The pictures of an animation in their order. */
export function framesOf<T>(tex: EffectTextures<T>, name: FrameName): readonly T[] {
  return Array.from({ length: FRAMES[name] }, (_, i) => tex[frameKey(name, i)]);
}

function canvasTexture({ w, h, draw }: Drawing): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('2D canvas is not available');
  draw(ctx);
  return Texture.from(canvas);
}

export function createEffectTextures(): EffectTextures<Texture> {
  const out: Partial<EffectTextures<Texture>> = {};
  for (const name of Object.keys(STILLS) as StillName[]) out[name] = canvasTexture(STILLS[name]());
  for (const name of Object.keys(FRAMES) as FrameName[]) {
    for (let i = 0; i < FRAMES[name]; i++) {
      out[frameKey(name, i)] = canvasTexture(ANIMATIONS[name](i));
    }
  }
  return out as EffectTextures<Texture>;
}

export function destroyEffectTextures(t: EffectTextures<Texture>): void {
  for (const tex of Object.values(t) as Texture[]) tex.destroy(true);
}
