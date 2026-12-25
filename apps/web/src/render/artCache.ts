/** The lasting store of the rendered pictures (docs/GRAFIK.md 9), see fileCache.ts. */
import { cachedFile, warmStore, type FileStore } from '../fileCache.ts';
import { allArtUrls } from './artManifest.ts';

/** Also in vite.config.ts. */
export const ART_STORE: FileStore = { cache: 'rr-art', type: 'image/' };

/** A picture from the store or from the net (and then into the store); null if neither has it. */
export function cachedArt(url: string): Promise<Blob | null> {
  return cachedFile(ART_STORE, url);
}

/** Time after the menu is shown before the pictures of all other figures are fetched. */
const WARM_DELAY_MS = 6000;

/** Fetches all pictures in the background, so that a match against a bot works without a net. */
export function warmArtStore(): void {
  warmStore(ART_STORE, allArtUrls, WARM_DELAY_MS);
}
