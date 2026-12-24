/**
 * Pure logic of matches between two humans (SPEC 14.3, D-099), used by the server to check and
 * book picks and by the client to run the match. Deterministic: everything follows from the
 * ticket and the picks (SPEC 6.1).
 */
import {
  applyPick,
  createMatch,
  endRound,
  getOffer,
  simulateToEnd,
  startBattle,
} from '../../engine/src/index.ts';
import type { MatchConfig, MatchState, PlayerConfig, Winner } from '../../engine/src/index.ts';
import {
  INTRO_MS,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  ROUND_END_MS,
  TICK_MS,
} from './data/online.ts';

/** The engine config of an online match. */
export function onlineConfigOf(match: {
  seed: number;
  players: readonly [PlayerConfig, PlayerConfig];
}): MatchConfig {
  return { seed: match.seed, players: [match.players[0], match.players[1]] };
}

export interface OnlineReplay {
  /** The match after all picks; every finished draft has been fought out. */
  state: MatchState;
  /**
   * The last pick ended a draft: ticks of the battle that followed it. null inside a draft and
   * before the first pick.
   */
  battleTicks: number | null;
}

/**
 * Plays all picks, battles included. The state is then in phase 'draft' (a pick is due) or
 * 'finished'. Throws on a pick that is not on offer or comes after the end, and on a broken
 * config: stored picks have been checked, so that is a fault and not a player's mistake.
 */
export function replayOnline(cfg: MatchConfig, picks: readonly number[]): OnlineReplay {
  const state = createMatch(cfg);
  let battleTicks: number | null = null;
  for (const slot of picks) battleTicks = playOnlinePick(state, slot);
  return { state, battleTicks };
}

/**
 * Applies one pick and, if it ends the draft, the whole battle and the end of the round.
 * Returns the ticks of that battle, else null. Throws if the slot is not on offer.
 */
export function playOnlinePick(state: MatchState, slot: number): number | null {
  applyPick(state, slot);
  if ((state.phase as string) !== 'battle') return null;
  const battle = startBattle(state);
  simulateToEnd(battle);
  const ticks = battle.tick;
  endRound(state);
  return ticks;
}

/** Slots on offer for the pick that is due; 0 when the match is finished. */
export function slotsOnOffer(state: MatchState): number {
  return state.phase === 'draft' ? getOffer(state).slots.length : 0;
}

/** How long an app at normal speed shows a battle, from the last pick to the next draft. */
export function battleDisplayMs(ticks: number): number {
  return INTRO_MS + ticks * TICK_MS + ROUND_END_MS;
}

/** The stored result of a match with this winner (player A = engine player 0). */
export function onlineResultOf(winner: Winner): 'a_won' | 'b_won' | 'draw' {
  if (winner === 'draw') return 'draw';
  return winner === 0 ? 'a_won' : 'b_won';
}

/** A code as typed or from a link: spaces and dashes removed, upper case; null if impossible. */
export function normalizeInviteCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  if (code.length !== INVITE_CODE_LENGTH) return null;
  return [...code].every((c) => INVITE_CODE_ALPHABET.includes(c)) ? code : null;
}

/** A new random code; `randInt` from a secure source. */
export function newInviteCode(randInt: (n: number) => number): string {
  let code = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
    code += INVITE_CODE_ALPHABET[randInt(INVITE_CODE_ALPHABET.length)];
  }
  return code;
}
