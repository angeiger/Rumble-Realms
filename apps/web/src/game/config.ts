/** Timing and setup of a local match (presentation only; game rules live in the engine). */
import type { CardId } from '@rumble-realms/engine';
import { STARTER_DECK } from '@rumble-realms/engine';

// Shared with the server, which adds them to the turn clock of online matches (D-099) and
// derives from them how soon a bot match can be over (`botMatchMinMs`).
export { BOT_THINK_MS, INTRO_MS, ROUND_END_MS, TICK_MS } from '@rumble-realms/shared';

/** Longest real time one `advance` call may cover, e.g. after the tab was in the background. */
export const MAX_FRAME_MS = 250;
/**
 * A pick of the bot that has been due this long is calculated on the main thread, without the
 * worker's answer. Well above the slowest decision (0.85 s in the VM), as phones are slower.
 */
export const BOT_WORKER_TIMEOUT_MS = 8000;

/** A report that the server wants later (too early, too many calls) is repeated after this time. */
export const REPORT_RETRY_MS = 10_000;
/** After so many repetitions the player decides ("try again"). */
export const REPORT_RETRIES = 6;

/** Start deck of every new player (SPEC 7.1). */
export const START_DECK: CardId[] = [...STARTER_DECK];

/** The loading screen of the start gives way to "no connection" after this time. */
export const START_PATIENCE_MS = 8000;

// --- Matches against humans (D-099) ---

/** A pick from the server is played at the earliest this long after the one before it. */
export const REMOTE_PICK_MS = 600;
/** The display may be this much later than the server's clock before it catches up. */
export const DISPLAY_LAG_MS = 3000;

/** The app reads a running match by itself this often: Realtime connected, or not. */
export const MATCH_READ_MS = 10_000;
export const MATCH_READ_OFFLINE_MS = 3000;
/** Waiting times before a failed call is repeated; the last one stays. */
export const RETRY_MS: readonly number[] = [500, 1000, 2000, 4000];
/** A call without an answer after this time counts as failed (dead mobile connection). */
export const CALL_TIMEOUT_MS = 10_000;
/** Reported after the deadline by this much, so that the server's clock has passed it, too. */
export const TIMEOUT_MARGIN_MS = 250;
/** The lobby is read again after this time, faster while waiting for an invited player. */
export const LOBBY_READ_MS = 15_000;
export const HOSTING_READ_MS = 5000;
