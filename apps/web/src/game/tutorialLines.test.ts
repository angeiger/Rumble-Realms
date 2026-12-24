import { describe, expect, it } from 'vitest';
import de from '../i18n/de.json';
import {
  coachDone,
  coachStep,
  LINE_MS,
  NEW_COACH,
  type Coach,
  type LineId,
} from './tutorialLines.ts';
import { createTutorialSession } from './tutorialSession.ts';
import type { GameSession, SessionSnapshot } from './types.ts';

const player = { name: 'x', isBot: false, deck: [], levels: {}, upgrades: {} };

function snap(over: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    phase: 'draft',
    round: 1,
    me: 0,
    players: [player, player],
    lives: [4, 2],
    turn: 0,
    picksLeft: [3, 3],
    offer: null,
    lastPick: null,
    roundResult: null,
    winner: null,
    speed: 1,
    activeUpgrades: [{}, {}],
    drums: [0, 0],
    ...over,
  };
}

function pickBy(who: 0 | 1): SessionSnapshot['lastPick'] {
  return { player: who, slot: 0, kind: 'spawn', card: 'archer', spawned: [1], forfeited: 0 };
}

function roundEnd(winner: 0 | 1 | 'draw', lives: [number, number], round = 1): SessionSnapshot {
  return snap({
    phase: 'roundEnd',
    round,
    turn: null,
    lives,
    roundResult: { round, lives, result: { winner, reason: 'elimination', ticks: 1, hp: [1, 0] } },
  } as Partial<SessionSnapshot>);
}

const run = (coach: Coach, ...snaps: SessionSnapshot[]): Coach => snaps.reduce(coachStep, coach);

describe('lines of the mascot', () => {
  it('asks for a card until one is played, then explains the turns', () => {
    let coach = run(NEW_COACH, snap());
    expect(coach.queue).toEqual(['pick']);
    expect(LINE_MS.pick).toBeNull();
    coach = run(coach, snap({ turn: 1, lastPick: pickBy(0) }));
    expect(coach.queue).toEqual(['turns']);
  });

  it('says nothing while the opponent begins', () => {
    expect(run(NEW_COACH, snap({ turn: 1 })).queue).toEqual([]);
  });

  it('keeps the same object if nothing changes', () => {
    const coach = run(NEW_COACH, snap());
    expect(coachStep(coach, snap())).toBe(coach);
    expect(coachStep(NEW_COACH, snap({ turn: 1 }))).toBe(NEW_COACH);
  });

  it('explains fighting and lives one after the other in the first battle', () => {
    let coach = run(NEW_COACH, snap(), snap({ phase: 'battle', turn: null, lastPick: pickBy(1) }));
    expect(coach.queue).toEqual(['auto', 'lives']);
    coach = coachDone(coach, 'auto');
    expect(coach.queue).toEqual(['lives']);
    // A line that is over does not come back.
    coach = run(coach, snap({ phase: 'battle', turn: null }));
    expect(coach.queue).toEqual(['lives']);
  });

  it('a short battle does not swallow the lives, and the extra card comes after them', () => {
    const coach = run(
      NEW_COACH,
      snap({ phase: 'battle', turn: null }),
      roundEnd(0, [4, 1]),
      snap({ round: 2, turn: 1, picksLeft: [3, 4] }),
    );
    expect(coach.queue).toEqual(['lives', 'bonusFoe']);
  });

  it('tells whoever lost about the extra card', () => {
    expect(run(NEW_COACH, roundEnd(0, [4, 1])).queue).toEqual(['bonusFoe']);
    expect(run(NEW_COACH, roundEnd(1, [3, 2])).queue).toEqual(['bonusMe']);
    expect(run(NEW_COACH, roundEnd('draw', [3, 1])).queue).toEqual(['bonusNone']);
    // The other case can still come in a later round, the same one does not repeat.
    const coach = coachDone(run(NEW_COACH, roundEnd(0, [4, 1])), 'bonusFoe');
    expect(run(coach, roundEnd(1, [3, 1], 2)).queue).toEqual(['bonusMe']);
    expect(run(coach, roundEnd(0, [4, 1], 2)).queue).toEqual([]);
  });

  it('promises no extra card after the last round', () => {
    expect(run(NEW_COACH, roundEnd(0, [4, 0], 2)).queue).toEqual([]);
  });

  it('is silent at the end', () => {
    const coach = run(
      NEW_COACH,
      snap({ phase: 'battle', turn: null }),
      snap({ phase: 'finished' }),
    );
    expect(coach.queue).toEqual([]);
  });

  it('a late tap or timer does not close the next line', () => {
    const coach = run(NEW_COACH, snap({ phase: 'battle', turn: null }));
    expect(coachDone(coach, 'pick')).toBe(coach);
  });

  it('every line has a text', () => {
    for (const line of Object.keys(LINE_MS)) expect(de).toHaveProperty([`tutorial.line.${line}`]);
  });
});

/** Plays the real practice fight and returns the lines in the order they were on the screen. */
function linesOf(session: GameSession, thinkMs: number): LineId[] {
  const shown: LineId[] = [];
  let coach = coachStep(NEW_COACH, session.getSnapshot());
  let lineMs = 0;
  let turnMs = 0;
  for (let i = 0; i < 100_000 && session.getSnapshot().phase !== 'finished'; i++) {
    const line = coach.queue[0];
    if (line !== undefined && shown.at(-1) !== line) {
      shown.push(line);
      lineMs = 0;
    }
    const { turn } = session.getSnapshot();
    turnMs = turn === 0 ? turnMs + 50 : 0;
    if (turnMs > thinkMs) {
      session.play(0);
      turnMs = 0;
    }
    session.advance(50);
    lineMs += 50;
    if (line !== undefined && lineMs >= (LINE_MS[line] ?? Infinity)) coach = coachDone(coach, line);
    coach = coachStep(coach, session.getSnapshot());
  }
  return shown;
}

describe('lines of the real practice fight', () => {
  for (const thinkMs of [100, 3000]) {
    it(`all of them appear without a tap (${thinkMs} ms per pick)`, () => {
      const session = createTutorialSession({ playerName: 'Anna', opponentName: 'Bert' });
      expect(linesOf(session, thinkMs)).toEqual([
        'pick',
        'turns',
        'auto',
        'lives',
        'bonusFoe',
        'army',
      ]);
    });
  }
});
