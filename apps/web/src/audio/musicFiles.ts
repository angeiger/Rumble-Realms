/**
 * The files of the music (D-117). `music.json` is written by `tools/music`, which also composes
 * and renders the pieces. The names contain a checksum, so a stored file never gets old.
 */
import { cachedFile, warmStore, type FileStore } from '../fileCache.ts';
import musicJson from './music.json';
import { useAudioSettings } from './settings.ts';

/** Loops that play on their own. */
export type TrackId = 'menu' | 'battle';
/** Played once at the end of a match. */
export type JingleId = 'win' | 'lose';
/** `final` is an extra layer for `battle`: same length, same harmony, heard on top. */
export type MusicId = TrackId | JingleId | 'final';

export interface MusicFile {
  file: string;
  bytes: number;
  /** Length of the loop or of the jingle. */
  seconds: number;
  /**
   * Loops only: where the loop begins in the file. Before and after it the file goes on with the
   * end and the beginning of the loop. Decoders disagree by some milliseconds about where a file
   * begins, but every window of the length of the loop is seamless.
   */
  start?: number;
}

export const MUSIC_FILES: Readonly<Record<MusicId, MusicFile>> = musicJson;
export const MUSIC_IDS = Object.keys(musicJson) as MusicId[];

/** Also in vite.config.ts. */
export const MUSIC_STORE: FileStore = { cache: 'rr-music', type: 'audio/' };

export function musicUrl(id: MusicId): string {
  return `${import.meta.env.BASE_URL}assets/music/${MUSIC_FILES[id].file}`;
}

export function allMusicUrls(): string[] {
  return MUSIC_IDS.map(musicUrl);
}

/** The compressed file from the store or the net; null if neither has it. */
export async function loadMusicFile(id: MusicId): Promise<ArrayBuffer | null> {
  const blob = await cachedFile(MUSIC_STORE, musicUrl(id));
  return blob === null ? null : await blob.arrayBuffer();
}

/** Time after the menu is shown before the music is fetched that has not been played yet. */
const WARM_DELAY_MS = 10_000;

/** Fetches all music in the background, so that it also plays without a net. */
export function warmMusicStore(): void {
  if (!useAudioSettings.getState().musicOn) return;
  warmStore(MUSIC_STORE, allMusicUrls, WARM_DELAY_MS);
}
