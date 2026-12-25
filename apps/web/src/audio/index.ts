/**
 * Sound of the game (SPEC 11, D-100). The rest of the app only uses this file:
 *
 *   startAudio()               once at startup (main.tsx)
 *   playSfx(cue)               a single effect (packs, level-up, clock)
 *   playBattleEvent(e, card)   an event of the battle, from the renderer
 *
 * Everything is a no-op until the first touch has unlocked the audio, and nothing here ever
 * throws. The effects are made in the browser with Web Audio; the music comes from files that
 * are fetched when they are needed (D-117).
 */
export { startAudio } from './director.ts';
export { playBattleEvent, playSfx } from './instance.ts';
export type { CueId } from './cues.ts';
