/**
 * Times and limits of online matches (SPEC 8.2, 14.3, D-099). The server books by them, the
 * client shows them. All times in milliseconds.
 */

// --- How long the client shows a round at normal speed. The server adds this to the first
// deadline of the next round, so the turn clock starts when the battle has been watched. ---

/** One engine tick in real time at speed 1 (20 ticks per second). */
export const TICK_MS = 50;
/** Transition (smoke over the field) between the last pick and the battle (D-045). */
export const INTRO_MS = 900;
/** How long the round result stays on screen before the next draft starts. */
export const ROUND_END_MS = 2500;
/**
 * A bot's pick is played this long after the pick before it, for the feel of a real opponent
 * (SPEC 4.3). The app cannot leave this time out.
 */
export const BOT_THINK_MS = 1000;
/** Highest speed at which the app shows a battle. A battle cannot be skipped. */
export const MAX_BATTLE_SPEED = 2;

// --- Turn clock ---

/** Time per pick against a human (SPEC 4.3); this is what the countdown shows. */
export const PICK_TIME_MS = 15_000;
/** Added on the server only, for the way of a pick through the network. */
export const PICK_GRACE_MS = 2_000;
/** Added to the very first deadline of a match: both apps still have to open it. */
export const MATCH_START_MS = 8_000;
/** So many missed picks in a row of one player count as giving up (D-093). */
export const MISSED_PICKS_LIMIT = 2;
/**
 * A pick that is overdue by more than this ends the match at once: nobody was there to claim
 * the timeout, so both have been away. The player whose pick is due gives up.
 */
export const STALE_MATCH_MS = 60_000;

// --- Matchmaking (SPEC 8.2) ---

/** Largest Elo difference at the start of the search. */
export const QUEUE_WINDOW = 100;
/** The window grows by QUEUE_WINDOW_STEP every QUEUE_STEP_MS. */
export const QUEUE_WINDOW_STEP = 50;
export const QUEUE_STEP_MS = 5_000;
/** Without a human opponent after this time the player gets a bot. */
export const QUEUE_BOT_AFTER_MS = 20_000;
/** The client asks again after this time. */
export const QUEUE_POLL_MS = 2_000;
/** Who has not asked for this long is no longer waiting (app closed). */
export const QUEUE_SEEN_MS = 7_000;

// --- Invitations ---

/** Lifetime of a challenge to a friend. */
export const CHALLENGE_TTL_MS = 3 * 60_000;
/** Lifetime of an invitation link. */
export const INVITE_LINK_TTL_MS = 30 * 60_000;
/** Without letters and digits that look alike (I, L, O, U, 0, 1). */
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const INVITE_CODE_LENGTH = 8;
