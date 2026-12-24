/**
 * The one audio system of the page and the calls the rest of the app uses (see index.ts):
 *
 *   playSfx(cue)               a single effect (interface, packs, level-up)
 *   playBattleEvent(e, card)   an event of the battle, from the renderer
 *
 * Everything is a no-op until the first touch has unlocked the audio, and nothing here ever
 * throws.
 */
import type { BattleEvent, CardId } from '@rumble-realms/engine';
import type { CueId } from './cues.ts';
import { AudioEngine } from './engine.ts';
import { cueForBattleEvent } from './events.ts';
import { MusicPlayer } from './music.ts';
import { SfxPlayer } from './sfx.ts';

export interface Audio {
  engine: AudioEngine;
  sfx: SfxPlayer;
  music: MusicPlayer;
}

let instance: Audio | null = null;

/** The one audio system of the page (created on first use; creates no AudioContext yet). */
export function getAudio(): Audio {
  if (instance === null) {
    const engine = new AudioEngine();
    instance = { engine, sfx: new SfxPlayer(engine), music: new MusicPlayer(engine) };
  }
  return instance;
}

/** Only for tests: replaces the audio system. */
export function setAudioForTests(audio: Audio | null): void {
  instance = audio;
}

export function playSfx(cue: CueId, delay = 0): void {
  try {
    if (instance === null) return;
    instance.sfx.play(cue, delay);
  } catch {
    // Sound never breaks the game.
  }
}

/** For the renderer: called for every battle event of a frame. Allocates nothing. */
export function playBattleEvent(e: BattleEvent, shooter?: CardId): void {
  try {
    if (instance === null || !instance.engine.ready) return;
    const cue = cueForBattleEvent(e, shooter);
    if (cue !== null) instance.sfx.play(cue);
  } catch {
    // Sound never breaks the game.
  }
}

