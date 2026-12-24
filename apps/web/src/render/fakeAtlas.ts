/** Test helper: an atlas without pictures, for tests of the views and effects without WebGL. */
import type { SpriteAtlas } from './atlas.ts';
import { NUMBER_CHARS, type NumberFont } from './numberFont.ts';
import type { QuadTexture } from './quads.ts';

function texture(): QuadTexture {
  const orig = { width: 100, height: 100 };
  return { orig, additive: { orig, additive: null } };
}

function anchored() {
  const t = texture();
  return { texture: t, anchorX: 0.5, anchorY: 0.9 };
}

/** Every name has its own texture, so that tests can tell the sprites apart. */
export function fakeAtlas(): SpriteAtlas {
  const cache = new Map<string, unknown>();
  const get = (key: string, make: () => unknown): unknown => {
    if (!cache.has(key)) cache.set(key, make());
    return cache.get(key);
  };
  const atlas = {
    generation: 1,
    fx: new Proxy({}, { get: (_, key) => get(`fx:${String(key)}`, texture) }),
    figure: (id: string, team: string) => get(`${id}:${team}`, anchored),
    /** Only the old drawings, unless a test puts sheets in here. */
    unit: () => null,
    want: () => undefined,
    ring: (team: string, champion = false) => get(`ring:${team}:${champion}`, anchored),
    crown: () => get('crown', anchored),
    glyph: (char: string) =>
      NUMBER_CHARS.includes(char) ? get(`glyph:${char}`, anchored) : undefined,
  };
  return atlas as unknown as SpriteAtlas;
}

export const FAKE_FONT: NumberFont = {
  advance: Object.fromEntries([...NUMBER_CHARS].map((c) => [c, 10])),
  kerning: {},
  ascent: 30,
  descent: 10,
};
