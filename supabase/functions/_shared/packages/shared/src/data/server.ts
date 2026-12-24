/**
 * Protection parameters of the server. These are not balance values: they limit what one
 * request may cost the Edge Function (hard limit 2 s CPU per request), how likely a manipulated
 * bot pick is found (`verifyBotMatch`, `serverCheckPolicy`), and how much a script or a second
 * account can earn. Honest players can only meet PACK_MIN_ROUNDS (the opponent leaves at once)
 * and PAIR_DAILY_MATCHES; the result screen then says why.
 */

/**
 * Most picks a reported match may have. A real match has fewer than 50 (at most 7 rounds of
 * at most 7 picks); the limit only keeps absurd bodies cheap to reject.
 */
export const MAX_REPORTED_PICKS = 400;

/**
 * Most decisions of the hard and master bots (and of any future, expensive level) the server
 * recomputes per report. They are expensive (Monte Carlo: tens of milliseconds in round 1, up
 * to about 0.8 s for master and about 1 s for hard in late rounds in the VM, D-095), so the
 * server checks a random sample: after the replay, in random order, every decision of the
 * match with the same chance. The client cannot know which. In practice VERIFY_BUDGET_MS
 * usually ends the sample earlier; this cap keeps the cost bounded on fast machines too. A cheat that changes k of n bot picks stays undetected with probability
 * C(n - k, c) / C(n, c) for c checked decisions (one changed pick: 1 - c / n).
 */
export const HARD_CHECK_MAX = 6;

/**
 * Time budget in milliseconds for the sampled bot checks: no further decision is recomputed
 * once this much time has passed since the check started (the replay is included; it always
 * runs to the end, and the first sampled check always runs). A check already started takes its
 * full time, so the worst case is replay + budget + one late decision; with the 2 s CPU limit
 * of an Edge Function that leaves room for a cold start and the database work.
 */
export const VERIFY_BUDGET_MS = 250;

/**
 * A reported bot match must be at least this share of the shortest time as old in which the app
 * can show it (`botMatchMinMs`). The other half is the safety margin for clocks and frames.
 */
export const REPORT_MIN_SHARE = 0.5;

/** Rounds that must have been fought before the winner of a ranked match gets a pack. */
export const PACK_MIN_ROUNDS = 1;

/**
 * So many ranked matches of the same two players per day (UTC) book Elo and a pack. Further ones
 * still count as games and give the consolation gold.
 */
export const PAIR_DAILY_MATCHES = 10;

/**
 * Most calls of one account per minute. The app itself needs at most about 40 (searching: 30;
 * a running match on a bad network: up to 15 repeated picks and as many repeated claims).
 */
export const MAX_CALLS_PER_MINUTE = 240;

/**
 * Most friends plus own open requests of one player, and, counted separately, most open requests
 * a player may have received (D-094). Only a guard against spam; a friends list is far shorter.
 * Received requests do not use up the player's own limit.
 */
export const MAX_FRIENDSHIPS = 100;

/** Number of players the global leaderboard shows (D-094). */
export const LEADERBOARD_SIZE = 100;
