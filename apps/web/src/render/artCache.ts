/**
 * The lasting store of the rendered pictures (SPEC 15, docs/GRAFIK.md 9). Their names contain a
 * checksum, so a stored file never gets old. The service worker answers `/assets/` from the same
 * store (vite.config.ts); the page also uses it directly, because it is not yet under the control
 * of the service worker during the very first visit.
 */
import { allArtUrls } from './artManifest.ts';

/** Also in vite.config.ts. */
export const ART_CACHE = 'rr-art';

function store(): Promise<Cache> | null {
  if (!import.meta.env.PROD || typeof caches === 'undefined') return null;
  return caches.open(ART_CACHE);
}

/** Missing files are answered with the page itself (single page app), which is no picture. */
export function isPicture(response: Response): boolean {
  return response.ok && (response.headers.get('content-type') ?? '').startsWith('image/');
}

/** A picture from the store or from the net (and then into the store); null if neither has it. */
export async function cachedArt(url: string): Promise<Blob | null> {
  let cache: Cache | null = null;
  try {
    cache = await store();
    const hit = await cache?.match(url);
    if (hit !== undefined) return await hit.blob();
  } catch {
    // No access to the store (private mode): the net has to do.
  }
  try {
    const response = await fetch(url);
    if (!isPicture(response)) return null;
    const copy = response.clone();
    if (cache !== null) await cache.put(url, copy).catch(() => undefined);
    return await response.blob();
  } catch {
    return null;
  }
}

function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => resolve(), { timeout: 5000 });
    } else window.setTimeout(resolve, 300);
  });
}

/** Deletes stored files that this version of the app does not use, and lists what is missing. */
export async function tidyStore(cache: Cache, wanted: readonly string[]): Promise<string[]> {
  const base = 'http://x';
  const path = (url: string): string => new URL(url, base).pathname;
  const keep = new Set(wanted.map(path));
  const have = new Set<string>();
  for (const request of await cache.keys()) {
    const p = path(request.url);
    if (keep.has(p)) have.add(p);
    else await cache.delete(request);
  }
  return wanted.filter((url) => !have.has(path(url)));
}

/** Time after the menu is shown before the pictures of all other figures are fetched. */
const WARM_DELAY_MS = 6000;
let warming = false;

/**
 * Fetches every picture once, one after the other and only while the page has nothing else to do,
 * so that a match against a bot works without a net from then on. Not in data saver mode.
 */
export function warmArtStore(): void {
  if (warming) return;
  // No access to the store (private mode): nothing can be kept, and that is no error.
  const opened = store()?.catch(() => null) ?? null;
  if (opened === null) return;
  const { connection } = navigator as { connection?: { saveData?: boolean } };
  if (connection?.saveData === true) return;
  warming = true;
  void (async () => {
    await new Promise((resolve) => window.setTimeout(resolve, WARM_DELAY_MS));
    const cache = await opened;
    if (cache === null) return;
    let failed = 0;
    for (const url of await tidyStore(cache, allArtUrls())) {
      await whenIdle();
      if ((await cachedArt(url)) === null && ++failed >= 3) break;
    }
    // Without a net: the next time the menu is shown.
    if (failed > 0) warming = false;
  })().catch(() => {
    warming = false;
  });
}
