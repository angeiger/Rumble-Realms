/** The list of the music against the files, and the limits of D-117. */
/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MUSIC_FILES, MUSIC_IDS, allMusicUrls, loadMusicFile, musicUrl } from './musicFiles.ts';

const PUBLIC = fileURLToPath(new URL('../../public/', import.meta.url));
const read = (id: (typeof MUSIC_IDS)[number]): Buffer => readFileSync(PUBLIC + musicUrl(id));

describe('music files', () => {
  it('has both loops, the extra layer and the jingles', () => {
    expect([...MUSIC_IDS].sort()).toEqual(['battle', 'final', 'lose', 'menu', 'win']);
  });

  it.each(MUSIC_IDS)('%s: is an MP3 file with its checksum in the name', (id) => {
    const data = read(id);
    const { file, bytes } = MUSIC_FILES[id];
    expect(data.length).toBe(bytes);
    const sum = createHash('sha256').update(data).digest('hex').slice(0, 8);
    expect(file).toBe(`${id}.${sum}.mp3`);
    // First frame: MPEG 1, layer 3.
    expect(data[0]).toBe(0xff);
    expect((data[1] as number) & 0xfe).toBe(0xfa);
  });

  it('nothing else lies in the folder', () => {
    const present = readdirSync(`${PUBLIC}assets/music`).map((f) => `/assets/music/${f}`);
    expect(present.sort()).toEqual(allMusicUrls().sort());
  });

  it('stays below 4 MB', () => {
    const total = MUSIC_IDS.reduce((sum, id) => sum + read(id).length, 0);
    expect(total).toBeLessThanOrEqual(4e6);
  });

  it('loops are long, and whole samples at the usual rates', () => {
    for (const id of ['menu', 'battle', 'final'] as const) {
      const { seconds, start } = MUSIC_FILES[id];
      expect(seconds).toBeGreaterThanOrEqual(90);
      expect(seconds).toBeLessThanOrEqual(120);
      // More than any decoder adds or cuts at the beginning.
      expect(start).toBeGreaterThanOrEqual(0.1);
      for (const rate of [44100, 48000]) {
        expect(Math.abs(seconds * rate - Math.round(seconds * rate))).toBeLessThan(0.05);
      }
    }
  });

  it('the extra layer fits the battle loop', () => {
    expect(MUSIC_FILES.final.seconds).toBe(MUSIC_FILES.battle.seconds);
    expect(MUSIC_FILES.final.start).toBe(MUSIC_FILES.battle.start);
  });

  it('jingles are short', () => {
    for (const id of ['win', 'lose'] as const) {
      expect(MUSIC_FILES[id].start).toBeUndefined();
      expect(MUSIC_FILES[id].seconds).toBeGreaterThanOrEqual(3);
      expect(MUSIC_FILES[id].seconds).toBeLessThanOrEqual(6);
    }
  });
});

describe('loading', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (type: string) => () =>
    Promise.resolve(new Response('abc', { headers: { 'content-type': type } }));

  it('gives the bytes of the file', async () => {
    vi.stubGlobal('fetch', answer('audio/mpeg'));
    expect((await loadMusicFile('menu'))?.byteLength).toBe(3);
  });

  it('answers null without a net and for the page that is sent for a missing file', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    expect(await loadMusicFile('menu')).toBeNull();
    vi.stubGlobal('fetch', answer('text/html'));
    expect(await loadMusicFile('menu')).toBeNull();
  });
});
