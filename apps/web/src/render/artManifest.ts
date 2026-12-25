/**
 * The rendered pictures of the game (docs/GRAFIK.md): which figures and arenas have one, where the
 * files are and how the pictures of a figure are cut out. The two manifests are written by
 * `tools/art`; simple drawings stand in for whatever is missing in them. No Pixi in here.
 */
import type { ArenaThemeKind } from './arenaThemes.ts';
import arenasJson from './art/arenas.json';
import unitsJson from './art/units.json';
import type { FigureId, Team } from './figures.ts';

/** [x, y, w, h] on the sheet, [left, top, headX, headY, tipX, tipY] relative to the ground point. */
export type RawFrame = readonly [
  x: number,
  y: number,
  w: number,
  h: number,
  left: number,
  top: number,
  headX: number,
  headY: number,
  tipX: number,
  tipY: number,
];

export interface RawClip {
  loop?: boolean;
  front: readonly RawFrame[];
  back?: readonly RawFrame[];
}

export type ClipName = 'idle' | 'walk' | 'attack' | 'special' | 'death';

/** Units of all places and sizes a figure has in the game: 100 are one figure width. */
export const SHEET_FIGURE = 100;

/** One figure of `art/units.json`. */
export interface RawUnit {
  files: Readonly<Record<Team | `${Team}Card`, string>>;
  size: readonly [width: number, height: number];
  /** Pixels of the sheet per figure width; big figures have fewer than `SHEET_FIGURE`. */
  px?: number;
  /** Index of the picture of the hit in the clip `attack`. */
  hit: number;
  /** Fields a figure of normal size walks during one round of the clip `walk`. */
  stride: number;
  clips: Readonly<Partial<Record<ClipName, RawClip>>>;
}

/** What moves at a place of a plate, see ambientMotion.ts. */
export type LifeKind =
  | 'smoke'
  | 'pennant'
  | 'butterfly'
  | 'bubbles'
  | 'firefly'
  | 'mist'
  | 'lantern'
  | 'rune'
  | 'twinkle'
  | 'snow'
  | 'aurora'
  | 'lava'
  | 'embers';

/** Place in cells from the upper left corner of the field. */
export type LifeSpot = readonly [kind: LifeKind, x: number, y: number, size: number];

/** One arena of `art/arenas.json`: the field of 12 x 24 cells lies in the middle of the plate. */
export interface ArenaPlate {
  file: string;
  /** Smaller picture for the title screen. */
  title: string;
  /** Pixels per cell of `file`. */
  cell: number;
  cols: number;
  rows: number;
  /** Colour around the plate, `#rrggbb`. */
  canvas: string;
  life: readonly LifeSpot[];
}

export const UNIT_MANIFEST = unitsJson as unknown as Readonly<Partial<Record<FigureId, RawUnit>>>;
export const ARENA_MANIFEST = arenasJson as unknown as Readonly<
  Partial<Record<ArenaThemeKind, ArenaPlate>>
>;

/** Value of a query parameter that only counts during development. */
export function devParam(name: string): string | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  return new URLSearchParams(window.location?.search ?? '').get(name);
}

export const CLIP_IDLE = 0;
export const CLIP_WALK = 1;
export const CLIP_ATTACK = 2;
export const CLIP_SPECIAL = 3;
export const CLIP_DEATH = 4;
export type ClipId = 0 | 1 | 2 | 3 | 4;
export const CLIP_NAMES: readonly ClipName[] = ['idle', 'walk', 'attack', 'special', 'death'];

export const VIEW_FRONT = 0;
export const VIEW_BACK = 1;
export type ViewId = 0 | 1;

/** What the animation has to know of a figure. */
export interface UnitArt {
  readonly raw: RawUnit;
  /** Pictures per clip, by `ClipId`; 0 if the figure has no such clip. */
  readonly counts: readonly number[];
  readonly loops: readonly boolean[];
  readonly hit: number;
  readonly stride: number;
  /** Top of the head (with ears or hat) while standing, 100 = one figure width above the ground (for bars and numbers). */
  readonly headTop: number;
}

/** What may count as part of the head above the head point, 100 = one figure width. */
const HEAD_GEAR = 16;

/** Size and points of a picture in the game, relative to the ground point; 100 = one figure width. */
export interface FrameBox {
  width: number;
  height: number;
  left: number;
  top: number;
  headX: number;
  headY: number;
  tipX: number;
  tipY: number;
}

export function frameBox(raw: RawUnit, frame: RawFrame): FrameBox {
  const k = SHEET_FIGURE / (raw.px ?? SHEET_FIGURE);
  const [, , w, h, left, top, headX, headY, tipX, tipY] = frame;
  return {
    width: w * k,
    height: h * k,
    left: left * k,
    top: top * k,
    headX: headX * k,
    headY: headY * k,
    tipX: tipX * k,
    tipY: tipY * k,
  };
}

/** Prepares one entry of the manifest. */
export function unitArt(raw: RawUnit): UnitArt {
  const clips = CLIP_NAMES.map((name) => raw.clips[name]);
  const idle = [...(raw.clips.idle?.front ?? []), ...(raw.clips.idle?.back ?? [])].map((f) =>
    frameBox(raw, f),
  );
  const head = Math.max(0, ...idle.map((f) => -f.headY));
  // Ears and hats belong to the head; plumes, wings and weapons above it do not.
  const lowest = Math.min(...idle.map((f) => -f.top));
  const headTop = Math.max(head, Math.min(lowest, head + HEAD_GEAR));
  return {
    raw,
    counts: clips.map((c) => c?.front.length ?? 0),
    loops: clips.map((c) => c?.loop === true),
    hit: raw.hit,
    stride: raw.stride,
    headTop,
  };
}

const arts = new Map<FigureId, UnitArt | null>();

/** The rendered pictures of a figure, or null if it has none. */
export function artOf(figure: FigureId): UnitArt | null {
  let art = arts.get(figure);
  if (art === undefined) {
    const raw = UNIT_MANIFEST[figure];
    art = raw === undefined ? null : unitArt(raw);
    arts.set(figure, art);
  }
  return art;
}

/** The pictures of a view of a clip; clips with one view only show that. */
export function rawFrames(raw: RawUnit, clip: ClipId, view: ViewId): readonly RawFrame[] {
  const c = raw.clips[CLIP_NAMES[clip] as ClipName];
  if (c === undefined) return [];
  return view === VIEW_BACK ? (c.back ?? c.front) : c.front;
}

const BASE = import.meta.env.BASE_URL;

export function sheetUrl(figure: FigureId, team: Team): string | null {
  const art = artOf(figure);
  return art === null ? null : `${BASE}assets/units/${figure}/${art.raw.files[team]}`;
}

/** The big portrait of a figure for cards and dialogs (a square). */
export function portraitUrl(figure: FigureId, team: Team): string | null {
  const art = artOf(figure);
  return art === null ? null : `${BASE}assets/units/${figure}/${art.raw.files[`${team}Card`]}`;
}

/** The plate of an arena, or null if it has none. */
export function plateOf(kind: ArenaThemeKind): ArenaPlate | null {
  return ARENA_MANIFEST[kind] ?? null;
}

export function plateUrl(file: string): string {
  return `${BASE}assets/arenas/${file}`;
}

/** The addresses of all pictures there are, those needed for a battle first. */
export function allArtUrls(): string[] {
  const units: string[] = [];
  const cards: string[] = [];
  for (const [id, raw] of Object.entries(UNIT_MANIFEST)) {
    const at = `${BASE}assets/units/${id}/`;
    units.push(at + raw.files.own, at + raw.files.enemy);
    cards.push(at + raw.files.ownCard, at + raw.files.enemyCard);
  }
  const plates = Object.values(ARENA_MANIFEST);
  return [
    ...units,
    ...plates.map((p) => plateUrl(p.file)),
    ...cards,
    ...plates.map((p) => plateUrl(p.title)),
  ];
}
