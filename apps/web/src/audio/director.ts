/**
 * Connects the sound to the app without touching the screens: gestures unlock the audio,
 * settings and page visibility steer the engine, the game store tells which music and which
 * jingles fit, and one click listener gives every button its sound.
 */
import { useGameStore, type GameStore } from '../game/store.ts';
import type { SessionSnapshot } from '../game/types.ts';
import { cuesForSnapshot, isFinalPhase, jingleFor, musicFor } from './events.ts';
import { getAudio, type Audio } from './instance.ts';
import { useAudioSettings, type AudioSettings } from './settings.ts';
import type { TrackId } from './musicFiles.ts';

/** What the director needs of `document`. */
export interface DocumentLike {
  hidden: boolean;
  addEventListener(type: string, listener: (event: Event) => void, options?: unknown): void;
  removeEventListener(type: string, listener: (event: Event) => void, options?: unknown): void;
}

/** Events after which browsers allow audio to start. */
export const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;

const CLICKABLE = 'button, [role="button"], [role="radio"], [role="tab"], [role="switch"], a[href]';

/** Whether a click on `target` should make the button sound. */
export function isSoundButton(target: unknown): boolean {
  const el = (target as Element | null)?.closest?.(CLICKABLE) as HTMLElement | null | undefined;
  if (el === null || el === undefined) return false;
  if ((el as HTMLButtonElement).disabled === true) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;
  return el.closest('[data-sfx="off"]') === null;
}

export interface DirectorOptions {
  audio?: Audio;
  doc?: DocumentLike;
  /** Schedules the click sound a moment later, so that a more specific sound can replace it. */
  defer?: (fn: () => void) => void;
}

let started = false;

/** Starts the sound system once; returns a function that stops it again (tests). */
export function startAudio(options: DirectorOptions = {}): () => void {
  if (options.audio === undefined && started) return () => undefined;
  if (typeof document === 'undefined' && options.doc === undefined) return () => undefined;
  const audio = options.audio ?? getAudio();
  const doc = options.doc ?? document;
  const defer = options.defer ?? ((fn) => void globalThis.setTimeout(fn, 0));
  if (options.audio === undefined) started = true;
  const cleanups: (() => void)[] = [];

  // Settings -> volumes.
  const applySettings = (s: AudioSettings): void =>
    audio.engine.setVolumes(s.sfxVolume, s.sfxOn, s.musicVolume, s.musicOn);
  applySettings(useAudioSettings.getState());
  cleanups.push(useAudioSettings.subscribe(applySettings));

  // First touch unlocks the audio (iOS, Chrome); later touches wake it up again if the
  // system paused it.
  const unlock = (): void => audio.engine.unlock();
  for (const type of UNLOCK_EVENTS) doc.addEventListener(type, unlock, { capture: true });
  cleanups.push(() => {
    for (const type of UNLOCK_EVENTS) doc.removeEventListener(type, unlock, { capture: true });
  });

  // Sound pauses while the page is in the background.
  const onVisibility = (): void => audio.engine.setHidden(doc.hidden);
  doc.addEventListener('visibilitychange', onVisibility);
  cleanups.push(() => doc.removeEventListener('visibilitychange', onVisibility));
  onVisibility();

  // A sound for every button. A more specific sound that comes right after the click
  // (card played, pack opened) replaces it.
  const onClick = (event: Event): void => {
    if (!isSoundButton(event.target)) return;
    defer(() => {
      if (audio.sfx.quietFor(0.12)) audio.sfx.play('click');
    });
  };
  doc.addEventListener('click', onClick, { capture: true });
  cleanups.push(() => doc.removeEventListener('click', onClick, { capture: true }));

  // Game store -> jingles and music.
  let lastSession: unknown = null;
  let lastSnapshot: SessionSnapshot | null = null;
  let lastTrack: TrackId | null | undefined;
  const onGame = (state: GameStore): void => {
    try {
      const { session, snapshot, screen } = state;
      if (session !== lastSession) {
        lastSession = session;
        lastSnapshot = null;
      }
      if (screen !== 'battle') {
        lastSnapshot = null;
      } else if (snapshot !== null && snapshot !== lastSnapshot) {
        for (const { cue, delay } of cuesForSnapshot(lastSnapshot, snapshot)) {
          const jingle = jingleFor(cue);
          if (jingle === null || !audio.music.playJingle(jingle, delay)) audio.sfx.play(cue, delay);
        }
        lastSnapshot = snapshot;
      }
      audio.music.setJinglesReady(screen === 'battle');
      audio.music.setFinal(screen === 'battle' && isFinalPhase(snapshot));
      const track = musicFor(screen, screen === 'battle' ? (snapshot?.phase ?? null) : null);
      if (track !== lastTrack) {
        lastTrack = track;
        audio.music.setTrack(track);
      }
    } catch {
      // Sound never breaks the game.
    }
  };
  onGame(useGameStore.getState());
  cleanups.push(useGameStore.subscribe(onGame));

  return () => {
    for (const fn of cleanups) fn();
    if (options.audio === undefined) started = false;
  };
}
