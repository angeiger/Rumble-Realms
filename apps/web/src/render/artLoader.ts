/**
 * Loads the sprite sheets of the figures. Only what can appear in the match is fetched; a figure
 * without a (loaded) sheet is replaced by a simple one, so nothing in here can stop the game.
 *
 * The compressed files are kept (at most 200 KB each), the decoded pictures are not: the atlas
 * holds a copy, and for the rare second build they are decoded again.
 */
import { hasUpgrade, upgradeRef, type CardId } from '@rumble-realms/engine';
import { artOf, sheetUrl } from './artManifest.ts';
import { cachedArt } from './artCache.ts';
import type { FigureId, Team } from './figures.ts';

export interface SheetKey {
  figure: FigureId;
  team: Team;
}

export type UpgradeMasks = Readonly<Partial<Record<CardId, number>>>;

/** Figures that appear during a battle although no card shows them, and the upgrade it needs. */
const UNDEAD = upgradeRef('skeleton.undead');
const LICH = upgradeRef('necromancer.lich_form');
const RUBBLE = upgradeRef('golem.rubble');

/**
 * Every figure that units of `deck` can turn into (see `figureFor`), without duplicates.
 * `upgrades`: the unlocked upgrades of the player; only those can become active in the match.
 */
export function figuresOf(deck: readonly CardId[], upgrades: UpgradeMasks): FigureId[] {
  const out = new Set<FigureId>(deck);
  const can = (ref: { card: CardId; index: number }): boolean =>
    deck.includes(ref.card) && hasUpgrade(upgrades[ref.card] ?? 0, ref.index);
  // Summoned skeletons have the skeleton upgrades of their owner, which need the card in the deck.
  if (can(UNDEAD)) out.add('zombie');
  if (deck.includes('necromancer')) out.add('summoned_skeleton');
  if (can(LICH)) out.add('ghost');
  if (can(RUBBLE)) out.add('mini_golem');
  return [...out];
}

/** The sheets of a match: each player's figures in the colour the local player sees them in. */
export function matchSheets(
  players: readonly { deck: readonly CardId[]; upgrades: UpgradeMasks }[],
  me: number,
): SheetKey[] {
  return players.flatMap((p, i) =>
    figuresOf(p.deck, p.upgrades)
      .filter((figure) => artOf(figure) !== null)
      .map((figure): SheetKey => ({ figure, team: i === me ? 'own' : 'enemy' })),
  );
}

const files = new Map<string, Promise<Blob | null>>();

/** The file of a sheet; null if it cannot be loaded (it is tried again the next time). */
export function fetchSheet({ figure, team }: SheetKey): Promise<Blob | null> {
  const url = sheetUrl(figure, team);
  if (url === null) return Promise.resolve(null);
  let file = files.get(url);
  if (file === undefined) {
    file = cachedArt(url).then((blob) => {
      if (blob === null) files.delete(url);
      return blob;
    });
    files.set(url, file);
  }
  return file;
}

/** Forgets the files (the match is over); the browser still has them in its cache. */
export function releaseSheets(): void {
  files.clear();
}

export type Picture = ImageBitmap | HTMLImageElement;

/** Decodes a picture without stopping the page; null if that fails. */
export async function decodePicture(blob: Blob): Promise<Picture | null> {
  try {
    if (typeof createImageBitmap === 'function') return await createImageBitmap(blob);
  } catch {
    // Some browsers cannot do it for every format: the way over an element is left.
  }
  if (typeof Image === 'undefined') return null;
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function closePicture(picture: Picture): void {
  if ('close' in picture) picture.close();
}
