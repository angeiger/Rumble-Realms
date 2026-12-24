/**
 * What the mascot says during the practice fight, and when (SPEC 9.4). Pure logic: `coachStep`
 * takes over a new snapshot, the screen shows `queue[0]` until it is tapped or its time is up.
 * The fight never waits for a line.
 */
import type { SessionSnapshot } from './types.ts';

export type LineId =
  'pick' | 'turns' | 'auto' | 'lives' | 'bonusFoe' | 'bonusMe' | 'bonusNone' | 'army';

/** How long a line stays if nobody taps it; null = until the player has done what it says. */
export const LINE_MS: Readonly<Record<LineId, number | null>> = {
  pick: null,
  turns: 5000,
  auto: 5500,
  lives: 6500,
  bonusFoe: 8000,
  bonusMe: 8000,
  bonusNone: 8000,
  army: 6000,
};

export interface Coach {
  /** Lines that have had their turn or are waiting for it; none comes twice. */
  readonly seen: readonly LineId[];
  /** The line on the screen, then the ones waiting. */
  readonly queue: readonly LineId[];
}

export const NEW_COACH: Coach = { seen: [], queue: [] };

/** The lines that this moment of the match calls for. */
function triggered(s: SessionSnapshot): LineId[] {
  const inBattle = s.phase === 'intro' || s.phase === 'battle';
  if (s.round === 1 && s.phase === 'draft') {
    const picked = s.lastPick !== null && s.lastPick.player === s.me;
    if (s.turn === s.me && s.lastPick === null) return ['pick'];
    return picked ? ['turns'] : [];
  }
  if (s.round === 1 && inBattle) return ['auto', 'lives'];
  if (s.phase === 'roundEnd' && s.roundResult !== null) {
    const { lives, result } = s.roundResult;
    if (lives[0] === 0 || lives[1] === 0) return []; // no next round
    if (result.winner === 'draw') return ['bonusNone'];
    return [result.winner === s.me ? 'bonusFoe' : 'bonusMe'];
  }
  if (s.round === 2 && inBattle) return ['army'];
  return [];
}

/** Whether the line still fits what is on the screen. */
function fits(line: LineId, s: SessionSnapshot): boolean {
  switch (line) {
    case 'pick':
      return s.phase === 'draft' && s.lastPick === null;
    case 'turns':
      return s.phase === 'draft';
    case 'auto':
      return s.phase === 'intro' || s.phase === 'battle';
    case 'lives':
      return s.phase !== 'finished';
    case 'bonusFoe':
    case 'bonusMe':
    case 'bonusNone':
      return s.phase === 'roundEnd' || s.phase === 'draft';
    case 'army':
      return s.phase === 'intro' || s.phase === 'battle';
  }
}

/** The coach after a new snapshot; the same object if nothing changes for it. */
export function coachStep(coach: Coach, snapshot: SessionSnapshot): Coach {
  const fresh = triggered(snapshot).filter((line) => !coach.seen.includes(line));
  const queue = [...coach.queue, ...fresh].filter((line) => fits(line, snapshot));
  if (fresh.length === 0 && queue.length === coach.queue.length) return coach;
  return { seen: [...coach.seen, ...fresh], queue };
}

/** Tapped or time up: `line` makes room for the next one. */
export function coachDone(coach: Coach, line: LineId): Coach {
  if (coach.queue[0] !== line) return coach;
  return { ...coach, queue: coach.queue.slice(1) };
}
