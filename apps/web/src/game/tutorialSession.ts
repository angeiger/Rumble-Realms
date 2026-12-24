/**
 * The practice fight of the tutorial (SPEC 9.4, D-102): a match with a fixed seed, fixed decks
 * and a scripted opponent. It exists only in the browser; the server never hears of it.
 *
 * Seed and script belong together: they are chosen so that the player starts, never sees a
 * special card and wins with (almost) any picks, in two rounds. The engine decides all of that,
 * so after a change of its rules or card values tutorialSession.test.ts may ask for another
 * TUTORIAL_SEED and TUTORIAL_SCRIPT.
 */
import {
  createMatch,
  currentPlayer,
  getOffer,
  type CardId,
  type MatchState,
  type PlayerConfig,
  type PlayerIndex,
} from '@rumble-realms/engine';
import { BOT_THINK_MS, START_DECK } from './config.ts';
import { createSessionCore, infoOf } from './sessionCore.ts';
import type { GameSession } from './types.ts';

export const TUTORIAL_SEED = 1_699_758;
/** The opponent starts weakened, so that two won rounds are enough. */
export const TUTORIAL_LIVES: readonly [number, number] = [4, 2];

const PLAYER: PlayerIndex = 0;
const OPPONENT: PlayerIndex = 1;

const OPPONENT_DECK: readonly CardId[] = ['healer', 'pyromancer', 'archer', 'shroomling'];

/** What the opponent plays: three cards in round 1, four in round 2 (it has lost round 1). */
export const TUTORIAL_SCRIPT: readonly CardId[] = [
  'healer',
  'pyromancer',
  'healer',
  'pyromancer',
  'healer',
  'pyromancer',
  'archer',
];

function levelOne(deck: readonly CardId[]): PlayerConfig {
  return { deck: [...deck], levels: Object.fromEntries(deck.map((card) => [card, 1])) };
}

/** The match at its start. The lives are set by hand: the engine always deals out four. */
export function createTutorialMatch(): MatchState {
  const match = createMatch({
    seed: TUTORIAL_SEED,
    players: [levelOne(START_DECK), levelOne(OPPONENT_DECK)],
  });
  match.lives = [TUTORIAL_LIVES[0], TUTORIAL_LIVES[1]];
  return match;
}

/**
 * The opponent's pick: the next card of the script. If the match has left the script (the player
 * has lost a round) or the card is not on offer, the first normal card.
 */
export function tutorialOpponentSlot(match: MatchState): number {
  const { slots } = getOffer(match);
  const played = match.army.filter((entry) => entry.player === OPPONENT).length;
  const wanted = slots.findIndex((s) => s.kind === 'spawn' && s.card === TUTORIAL_SCRIPT[played]);
  if (wanted >= 0) return wanted;
  return Math.max(
    0,
    slots.findIndex((s) => s.kind === 'spawn'),
  );
}

export interface TutorialSessionOptions {
  playerName: string;
  opponentName: string;
}

export function createTutorialSession(options: TutorialSessionOptions): GameSession {
  const match = createTutorialMatch();
  const [player, opponent] = match.config.players;
  return createSessionCore({
    match,
    // Not marked as a bot: the badge would only take the room of the skip button.
    players: [
      infoOf(options.playerName, false, player),
      infoOf(options.opponentName, false, opponent),
    ],
    me: PLAYER,
    auto: {
      due: (state) => currentPlayer(state) === OPPONENT,
      slot: tutorialOpponentSlot,
      delayMs: BOT_THINK_MS,
    },
  }).session;
}
