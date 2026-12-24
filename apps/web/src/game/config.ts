/** Timing and setup of a local match (presentation only; game rules live in the engine). */
import type { CardId } from '@rumble-realms/engine';
import { STARTER_DECK } from '@rumble-realms/engine';

// Shared with the server, which adds them to the turn clock of online matches (D-099).
export { INTRO_MS, ROUND_END_MS, TICK_MS } from '@rumble-realms/shared';

/** Longest real time one `advance` call may cover, e.g. after the tab was in the background. */
export const MAX_FRAME_MS = 250;
/** Bots pick after about a second, for the feel of a real opponent (SPEC 4.3). */
export const BOT_THINK_MS = 1000;

/** Start deck of every new player (SPEC 7.1). */
export const START_DECK: CardId[] = [...STARTER_DECK];
