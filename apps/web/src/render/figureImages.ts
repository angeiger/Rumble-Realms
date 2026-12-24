/** Gets the portraits of the figures ready in advance, so that cards show them instantly. */
import type { CardId } from '@rumble-realms/engine';
import { portraitUrl } from './artManifest.ts';
import type { Team } from './figures.ts';

/** Portraits fetched so far; the references keep them in memory. */
const portraits = new Map<string, HTMLImageElement>();

export function preloadFigures(cards: readonly CardId[], team: Team = 'own'): void {
  if (typeof Image === 'undefined') return;
  for (const card of cards) {
    const url = portraitUrl(card, team);
    if (url === null || portraits.has(url)) continue;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    // Without a net: the next time.
    img.onerror = () => portraits.delete(url);
    portraits.set(url, img);
  }
}
