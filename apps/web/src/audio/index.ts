/**
 * Sound of the game (SPEC 11, D-100). The rest of the app only uses this file:
 *
 *   startAudio()               once at startup (main.tsx)
 *   playSfx(cue)               a single effect (packs, level-up, clock)
 *   playBattleEvent(e, card)   an event of the battle, from the renderer
 *
 * Everything is a no-op until the first touch has unlocked the audio, and nothing here ever
 * throws. All sounds are made in the browser with Web Audio; there are no sound files.
 */
export { startAudio } from './director.ts';
export { playBattleEvent, playSfx } from './instance.ts';
export type { CueId } from './cues.ts';
