import {
  applyPick,
  cloneMatchState,
  currentPlayer,
  endRound,
  getOffer,
  hashState,
  OFFER_SIZE,
  simulateToEnd,
  startBattle,
  type CardId,
  type MatchState,
} from '@rumble-realms/engine';
import { describe, expect, it } from 'vitest';
import { START_DECK, TICK_MS } from './config.ts';
import {
  createTutorialMatch,
  createTutorialSession,
  TUTORIAL_LIVES,
  TUTORIAL_SCRIPT,
  tutorialOpponentSlot,
} from './tutorialSession.ts';
import type { SessionSnapshot } from './types.ts';

const ME = 0;
const OPPONENT = 1;

/** Every way the current draft can go: each pick of the player, the opponent by its script. */
function draftAll(start: MatchState): MatchState[] {
  let states = [start];
  while (states[0]?.phase === 'draft') {
    states = states.flatMap((state) => {
      if (currentPlayer(state) === OPPONENT) {
        return [applyPick(state, tutorialOpponentSlot(state))];
      }
      return [0, 1, 2].map((slot) => applyPick(cloneMatchState(state), slot));
    });
  }
  return states;
}

/** Fights the round out; returns the number of ticks. */
function fight(match: MatchState): number {
  const battle = startBattle(match);
  simulateToEnd(battle);
  endRound(match);
  return battle.tick;
}

/** Plays on to the end, the player always taking the same place of the offer. */
function playOn(start: MatchState, slot: number): MatchState {
  const match = cloneMatchState(start);
  while (match.phase !== 'finished') {
    if (match.phase === 'battle') fight(match);
    else applyPick(match, currentPlayer(match) === ME ? slot : tutorialOpponentSlot(match));
  }
  return match;
}

describe('practice fight of the tutorial', () => {
  it('starts with the start deck, the player first and the opponent weakened', () => {
    const match = createTutorialMatch();
    expect(match.lives).toEqual([...TUTORIAL_LIVES]);
    expect(currentPlayer(match)).toBe(ME);
    expect(match.config.players[ME].deck).toEqual(START_DECK);
    expect(Object.values(match.config.players[ME].levels)).toEqual([1, 1, 1, 1]);
  });

  // Every possible sequence of picks: 3 cards in 3 picks, two rounds, 729 matches. If the rules
  // or card values change and this fails, look for another seed and script.
  it('is won with practically any picks, in two short battles', { timeout: 60_000 }, () => {
    const seconds: number[][] = [[], []];
    const time = (round: number, ticks: number): void => {
      seconds[round - 1]?.push((ticks * TICK_MS) / 1000);
    };
    const first = draftAll(createTutorialMatch());
    expect(first).toHaveLength(27);
    let afterTwo = 0;
    const unlucky: MatchState[] = [];
    for (const one of first) {
      time(1, fight(one));
      expect(one.lives).toEqual([4, 1]); // the first round is always won
      for (const two of draftAll(one)) {
        time(2, fight(two));
        if (two.winner === ME) afterTwo++;
        else unlucky.push(two);
      }
    }
    expect(afterTwo + unlucky.length).toBe(729);
    expect(unlucky.length / 729).toBeLessThan(0.02);
    // After a lost second round the player still wins most of the time.
    const later = unlucky.flatMap((match) => [0, 1, 2].map((slot) => playOn(match, slot).winner));
    expect(later.filter((w) => w === ME).length).toBeGreaterThan(later.length / 2);
    const mean = (values: number[] = []): number =>
      values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean(seconds[0])).toBeLessThan(25);
    expect(mean(seconds[1])).toBeLessThan(35);
  });

  it('offers only normal cards, and the opponent keeps to its script', () => {
    const match = createTutorialMatch();
    const played: CardId[] = [];
    while (match.phase !== 'finished') {
      if (match.phase === 'battle') {
        simulateToEnd(startBattle(match));
        endRound(match);
        continue;
      }
      const { slots } = getOffer(match);
      const mine = currentPlayer(match) === ME;
      if (mine) expect(slots.map((s) => s.kind)).toEqual(['spawn', 'spawn', 'spawn']);
      const slot = mine ? 1 : tutorialOpponentSlot(match);
      if (!mine) {
        expect(slots[slot]?.kind).toBe('spawn');
        played.push((slots[slot] as { card: CardId }).card);
      }
      applyPick(match, slot);
    }
    expect(played).toEqual([...TUTORIAL_SCRIPT]);
  });

  it('the opponent still finds a card when the script is over', () => {
    const match = createTutorialMatch();
    for (let i = 0; i < 200 && match.phase !== 'finished'; i++) {
      if (match.phase === 'draft') {
        const slot = currentPlayer(match) === ME ? 0 : tutorialOpponentSlot(match);
        expect(slot).toBeGreaterThanOrEqual(0);
        expect(slot).toBeLessThan(OFFER_SIZE);
        applyPick(match, slot);
      } else {
        // The player loses every round, whatever has happened on the field.
        const battle = startBattle(match);
        simulateToEnd(battle);
        if (battle.result !== null) battle.result.winner = OPPONENT;
        endRound(match);
      }
    }
    expect(match.phase).toBe('finished');
    expect(match.lives).toEqual([0, TUTORIAL_LIVES[1]]);
  });

  it('runs the same way every time, whatever the frame length', () => {
    const play = (dt: number): { hash: string; end: SessionSnapshot } => {
      const session = createTutorialSession({ playerName: 'Anna', opponentName: 'Bert' });
      let pick = 0;
      for (let i = 0; i < 100_000 && session.getSnapshot().phase !== 'finished'; i++) {
        if (session.getSnapshot().turn === ME) session.play(pick++ % 3);
        session.advance(dt);
      }
      return { hash: hashState(session.battle), end: session.getSnapshot() };
    };
    const slow = play(16);
    const fast = play(250);
    expect(fast.hash).toBe(slow.hash);
    expect(fast.end).toEqual(slow.end);
    expect(slow.end.winner).toBe(ME);
    expect(slow.end.players.map((p) => p.name)).toEqual(['Anna', 'Bert']);
  });
});
