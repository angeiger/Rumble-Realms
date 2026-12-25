/**
 * Lasting stores for the big files of the game (SPEC 15): pictures and music. Their names contain
 * a checksum, so a stored file never gets old. The service worker answers `/assets/` from the same
 * stores (vite.config.ts); the page also uses them directly, because it is not yet under the
 * control of the service worker during the very first visit.
 */

/** One store: the name of the cache (also in vite.config.ts) and what its files are. */
export interface FileStore {
  cache: string;
  /** Start of the content type, e.g. `image/`. */
  type: string;
}

function open(store: FileStore): Promise<Cache> | null {
  if (!import.meta.env.PROD || typeof caches === 'undefined') return null;
  return caches.open(store.cache);
}

/** Missing files are answered with the page itself (single page app), which is of another type. */
export function isFileOf(store: FileStore, response: Response): boolean {
  return response.ok && (response.headers.get('content-type') ?? '').startsWith(store.type);
}

/** A file from the store or from the net (and then into the store); null if neither has it. */
export async function cachedFile(store: FileStore, url: string): Promise<Blob | null> {
  let cache: Cache | null = null;
  try {
    cache = await open(store);
    const hit = await cache?.match(url);
    if (hit !== undefined) return await hit.blob();
  } catch {
    // No access to the store (private mode): the net has to do.
  }
  try {
    const response = await fetch(url);
    if (!isFileOf(store, response)) return null;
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

const warming = new Set<string>();

/**
 * Fetches every file of a store once, one after the other and only while the page has nothing else
 * to do, so that the game works without a net from then on. Not in data saver mode.
 */
export function warmStore(store: FileStore, urls: () => string[], delayMs: number): void {
  if (warming.has(store.cache)) return;
  // No access to the store (private mode): nothing can be kept, and that is no error.
  const opened = open(store)?.catch(() => null) ?? null;
  if (opened === null) return;
  const { connection } = navigator as { connection?: { saveData?: boolean } };
  if (connection?.saveData === true) return;
  warming.add(store.cache);
  void (async () => {
    await new Promise((resolve) => window.setTimeout(resolve, delayMs));
    const cache = await opened;
    if (cache === null) return;
    let failed = 0;
    for (const url of await tidyStore(cache, urls())) {
      await whenIdle();
      if ((await cachedFile(store, url)) === null && ++failed >= 3) break;
    }
    // Without a net: the next time the menu is shown.
    if (failed > 0) warming.delete(store.cache);
  })().catch(() => {
    warming.delete(store.cache);
  });
}
