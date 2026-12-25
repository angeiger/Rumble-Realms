import { CARD_IDS, type CardId } from '@rumble-realms/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isFileOf, tidyStore } from '../fileCache.ts';
import { ART_STORE, cachedArt } from './artCache.ts';
import { fetchSheet, figuresOf, matchSheets, releaseSheets } from './artLoader.ts';
import { artOf } from './artManifest.ts';

const ALL = 0b111;
const all = (deck: readonly CardId[]) => Object.fromEntries(deck.map((c) => [c, ALL]));

describe('figuresOf', () => {
  it('adds what units can turn into', () => {
    const deck: CardId[] = ['skeleton', 'necromancer', 'golem', 'tnt'];
    expect(figuresOf(deck, all(deck)).sort()).toEqual(
      [...deck, 'zombie', 'summoned_skeleton', 'ghost', 'mini_golem'].sort(),
    );
  });

  it('leaves out what needs an upgrade the player does not have', () => {
    const deck: CardId[] = ['skeleton', 'necromancer', 'golem', 'tnt'];
    expect(figuresOf(deck, {}).sort()).toEqual([...deck, 'summoned_skeleton'].sort());
  });

  it('adds nothing to a deck of plain cards', () => {
    const deck: CardId[] = ['knight', 'archer', 'bat', 'healer'];
    expect(figuresOf(deck, all(CARD_IDS))).toEqual(deck);
  });
});

describe('matchSheets', () => {
  const players = [
    { deck: ['knight', 'archer'] as CardId[], upgrades: {} },
    { deck: ['bat'] as CardId[], upgrades: {} },
  ];

  it('has every figure only in the colour it is seen in', () => {
    expect(matchSheets(players, 0)).toEqual([
      { figure: 'knight', team: 'own' },
      { figure: 'archer', team: 'own' },
      { figure: 'bat', team: 'enemy' },
    ]);
    expect(matchSheets(players, 1).map((k) => k.team)).toEqual(['enemy', 'enemy', 'own']);
  });

  it('only names figures that have rendered pictures', () => {
    const deck = [...CARD_IDS];
    const keys = matchSheets([{ deck, upgrades: all(deck) }], 0);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(artOf(key.figure)).not.toBeNull();
  });
});

describe('loading', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    releaseSheets();
  });
  const picture = () => new Response('x', { headers: { 'content-type': 'image/webp' } });

  it('fetches a file once and gives it to everybody', async () => {
    const fetch = vi.fn(() => Promise.resolve(picture()));
    vi.stubGlobal('fetch', fetch);
    const [a, b] = await Promise.all([1, 2].map(() => fetchSheet({ figure: 'bat', team: 'own' })));
    expect(a).not.toBeNull();
    expect(b).toBe(a);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('answers null without a net, and tries again the next time', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    expect(await fetchSheet({ figure: 'bat', team: 'own' })).toBeNull();
    vi.stubGlobal('fetch', () => Promise.resolve(picture()));
    expect(await fetchSheet({ figure: 'bat', team: 'own' })).not.toBeNull();
  });

  it('does not take the page that is sent for a missing file for a picture', async () => {
    const page = () => new Response('<html>', { headers: { 'content-type': 'text/html' } });
    expect(isFileOf(ART_STORE, page())).toBe(false);
    vi.stubGlobal('fetch', () => Promise.resolve(page()));
    expect(await cachedArt('/assets/x.webp')).toBeNull();
  });

  it('tidyStore deletes old files and names the missing ones', async () => {
    const urls = ['http://h/assets/a.1.webp', 'http://h/assets/old.webp'];
    const gone: string[] = [];
    const cache = {
      keys: () => Promise.resolve(urls.map((url) => ({ url }))),
      delete: (r: { url: string }) => Promise.resolve(gone.push(r.url) > 0),
    } as unknown as Cache;
    expect(await tidyStore(cache, ['/assets/a.1.webp', '/assets/b.webp'])).toEqual([
      '/assets/b.webp',
    ]);
    expect(gone).toEqual(['http://h/assets/old.webp']);
  });
});
