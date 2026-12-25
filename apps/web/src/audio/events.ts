/** Which sound belongs to which event of the battle and of the match. */
import type { BattleEvent, CardId, ImpactKind } from '@rumble-realms/engine';
import type { Screen } from '../game/store.ts';
import type { SessionPhase, SessionSnapshot } from '../game/types.ts';
import type { CueId } from './cues.ts';
import type { JingleId, TrackId } from './musicFiles.ts';

const IMPACT_CUES: Record<ImpactKind, CueId> = {
  shell: 'blast',
  splash: 'blast',
  quake: 'quake',
  nova: 'nova',
  meteor: 'explosion',
};

/** The sound of a ranged shot depends on who fires. */
function shotCue(card: CardId | undefined): CueId {
  switch (card) {
    case 'musketeer':
      return 'gun';
    case 'pyromancer':
    case 'whelp':
      return 'fire';
    case 'frost_shaman':
    case 'necromancer':
      return 'magic';
    default:
      return 'arrow';
  }
}

/**
 * The cue for a battle event, or null if it stays silent. `shooter` is the card of the unit
 * that fires (for `shot`). Melee blows sound at the swing (`attack`), shots at the release;
 * `damage` stays silent because every blow and every arrow already has its own sound.
 */
export function cueForBattleEvent(e: BattleEvent, shooter?: CardId): CueId | null {
  switch (e.type) {
    case 'attack':
      return 'melee';
    case 'shot':
      return shotCue(shooter);
    case 'lob':
      return 'lob';
    case 'impact':
      return IMPACT_CUES[e.kind];
    case 'summon':
      return 'summon';
    case 'heal':
      return 'heal';
    case 'death':
      return 'death';
    case 'explosion':
      return 'explosion';
    case 'jump':
      return 'jump';
    case 'zone':
      return 'zone';
    case 'breath':
      return 'fire';
    case 'damage':
      return null;
  }
}

export interface CueRequest {
  cue: CueId;
  /** Seconds after the change. */
  delay: number;
}

/**
 * Sounds for the change from one snapshot of the same match to the next: own turn, a card
 * played, fight begins, round and match result, lost life. `prev` is null for the first
 * snapshot of a match.
 */
export function cuesForSnapshot(prev: SessionSnapshot | null, next: SessionSnapshot): CueRequest[] {
  const out: CueRequest[] = [];
  const me = next.me;

  if (next.phase === 'draft' && next.turn === me && (prev === null || prev.turn !== me)) {
    out.push({ cue: 'myTurn', delay: 0 });
  }

  if (
    prev !== null &&
    prev.phase === 'draft' &&
    next.lastPick !== null &&
    (next.phase === 'intro' ||
      prev.picksLeft[0] !== next.picksLeft[0] ||
      prev.picksLeft[1] !== next.picksLeft[1])
  ) {
    out.push({ cue: next.lastPick.kind === 'spawn' ? 'play' : 'special', delay: 0 });
  }

  const phaseChanged = prev === null || prev.phase !== next.phase;
  if (phaseChanged && next.phase === 'intro') out.push({ cue: 'battleStart', delay: 0 });

  const winner = next.roundResult?.result.winner;
  if (phaseChanged && next.phase === 'roundEnd' && winner !== undefined) {
    out.push({
      cue: winner === 'draw' ? 'roundDraw' : winner === me ? 'roundWin' : 'roundLose',
      delay: 0,
    });
  }
  if (phaseChanged && next.phase === 'finished') {
    const result = next.winner;
    if (result === 'draw' || result === null) out.push({ cue: 'roundDraw', delay: 0 });
    else out.push({ cue: result === me ? 'matchWin' : 'matchLose', delay: 0.2 });
  }

  if (prev !== null && next.lives[me] < prev.lives[me]) {
    // After the short jingle of the round, not on top of it.
    out.push({ cue: 'lifeLost', delay: 0.7 });
  }
  return out;
}

/** The orchestral jingle that replaces a cue, if it is loaded. */
export function jingleFor(cue: CueId): JingleId | null {
  return cue === 'matchWin' ? 'win' : cue === 'matchLose' ? 'lose' : null;
}

/** The deciding phase: at least one player has only one life left. */
export function isFinalPhase(snapshot: SessionSnapshot | null): boolean {
  if (snapshot === null || snapshot.phase === 'finished') return false;
  return Math.min(...snapshot.lives) <= 1;
}

/** The loop that fits the screen: the battle loop all through a match, none on the result. */
export function musicFor(screen: Screen, phase: SessionPhase | null): TrackId | null {
  if (screen === 'menu') return 'menu';
  return phase === 'finished' ? null : 'battle';
}
