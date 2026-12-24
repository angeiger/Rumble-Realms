/**
 * The part of a match on the screen that bot matches (session.ts) and matches against humans
 * (onlineSession.ts) share: the order draft, intro, battle, roundEnd, finished, the snapshot and
 * the one clock `advance(dtMs)` (D-035). It knows neither timers nor the time of day.
 *
 * Who picks for the side that is not the local player is decided by `auto`.
 */
import {
  applyPick,
  currentPlayer,
  endRound,
  getOffer,
  picksRemaining,
  simulateToEnd,
  startBattle,
  stepTick,
  type BattleEvent,
  type BattleState,
  type MatchState,
  type PlayerConfig,
  type PlayerIndex,
  type RoundOutcome,
  type Winner,
} from '@rumble-realms/engine';
import { useBattleSpeed } from './battleSpeed.ts';
import { INTRO_MS, MAX_FRAME_MS, ROUND_END_MS, TICK_MS } from './config.ts';
import type {
  BattleSpeed,
  FrameInfo,
  GameSession,
  PlayerInfo,
  SessionPhase,
  SessionSnapshot,
} from './types.ts';

export interface SessionCoreOptions {
  /** The match to show, possibly with picks already replayed (`replayPicks`). */
  match: MatchState;
  players: [PlayerInfo, PlayerInfo];
  me: PlayerIndex;
  /** Picks that do not come from `play`: the bot's, or the ones the server has sent. */
  auto: {
    /** Whether the pick that is due is made here. The local player cannot play it then. */
    due(match: MatchState): boolean;
    /** Its slot; called once, right before the pick. */
    slot(match: MatchState): number;
    /** Time since the pick before (or the start of the draft) until it is played. */
    delayMs: number;
    /**
     * Whether `slot` can be called; without it, always. Asked in every `advance` while the pick
     * is due, also before `delayMs` is over, so that a calculation can start early. `waitedMs`
     * is the time counted towards `delayMs`. The pick is played once both are fulfilled.
     */
    ready?(match: MatchState, waitedMs: number): boolean;
  };
  /** Called after every pick with all picks of the match so far. `own`: made by `play`. */
  onPick?: (picks: readonly number[], own: boolean) => void;
}

export interface SessionCore {
  session: GameSession;
  /** The engine state on the screen. */
  readonly match: MatchState;
  /** Shows another state of the match (phase draft, battle: from its start, or finished). */
  replace(match: MatchState): void;
  /** Ends the match at once with this winner, whatever is on the screen. */
  finish(winner: Winner): void;
  /** Leaves out `ms` of the intro, battle and round end on the screen, at normal speed. */
  skip(ms: number): void;
  /** Time until the next draft at the current speed, if the round's battle takes `ticks`. */
  untilNextDraft(ticks: number): number;
}

/** At most this many ticks per `advance` call; the rest of the time is dropped. */
const MAX_TICKS_PER_FRAME = 10;

export function infoOf(name: string, isBot: boolean, config: PlayerConfig): PlayerInfo {
  return {
    name,
    isBot,
    deck: [...config.deck],
    levels: { ...config.levels },
    upgrades: { ...(config.upgrades ?? {}) },
  };
}

/**
 * Plays `picks` into `match` without display. A battle that follows a pick is calculated to
 * the end, except after the last pick (it is then shown). Returns false if a pick is invalid.
 */
export function replayPicks(match: MatchState, picks: readonly number[]): boolean {
  try {
    for (const [i, slot] of picks.entries()) {
      if ((match.phase as string) !== 'draft') return false;
      if (!Number.isInteger(slot) || slot < 0 || slot >= getOffer(match).slots.length) return false;
      applyPick(match, slot);
      if (i < picks.length - 1 && match.phase === 'battle') {
        simulateToEnd(startBattle(match));
        endRound(match);
      }
    }
    return true;
  } catch {
    return false;
  }
}

/** Lives after the finished battle, computed like `endRound` does (shown during `roundEnd`). */
function outcomeOf(match: MatchState): RoundOutcome {
  const result = match.battle.result;
  if (result === null) throw new Error('outcomeOf: the battle has no result yet');
  const lives: [number, number] = [match.lives[0], match.lives[1]];
  if (result.winner === 'draw') {
    lives[0]--;
    lives[1]--;
  } else {
    lives[result.winner === 0 ? 1 : 0]--;
  }
  lives[0] = Math.max(0, lives[0]);
  lives[1] = Math.max(0, lives[1]);
  return {
    round: match.round,
    result: { ...result, hp: [result.hp[0], result.hp[1]] },
    lives,
  };
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function phaseOf(match: MatchState): SessionPhase {
  if (match.phase === 'finished') return 'finished';
  return match.phase === 'battle' ? 'intro' : 'draft';
}

function lastRound(match: MatchState): RoundOutcome | null {
  return match.phase === 'finished' ? (match.rounds[match.rounds.length - 1] ?? null) : null;
}

export function createSessionCore(options: SessionCoreOptions): SessionCore {
  const { players, me, auto } = options;
  let match = options.match;
  const events: BattleEvent[] = [];

  let phase: SessionPhase = phaseOf(match);
  // Every match starts at the speed the player chose in the settings (SPEC 10).
  let speed: BattleSpeed = useBattleSpeed.getState().speed;
  let roundResult: RoundOutcome | null = lastRound(match);
  /** Set by `finish`: the match ended without being played to its end. */
  let forced: { winner: Winner; lives: [number, number] } | null = null;
  /** Time spent in the current stage: since the last pick, intro or round end pause. */
  let timerMs = 0;
  /** Real time (times speed) not yet turned into ticks. */
  let tickAccMs = 0;

  let snapshot: SessionSnapshot;
  const listeners = new Set<() => void>();

  function shownLives(): [number, number] {
    if (forced !== null) return [forced.lives[0], forced.lives[1]];
    const lives = phase === 'roundEnd' && roundResult !== null ? roundResult.lives : match.lives;
    return [lives[0], lives[1]];
  }

  function buildSnapshot(): SessionSnapshot {
    const inDraft = phase === 'draft';
    const turn = inDraft ? currentPlayer(match) : null;
    const offer =
      inDraft && turn === me ? getOffer(match).slots.map((slot) => ({ ...slot })) : null;
    const last = match.lastPick;
    const snap: SessionSnapshot = {
      phase,
      round: match.round,
      me,
      players,
      lives: shownLives(),
      turn,
      picksLeft: inDraft ? [picksRemaining(match, 0), picksRemaining(match, 1)] : [0, 0],
      offer,
      lastPick: last === null ? null : { ...last, spawned: [...last.spawned] },
      roundResult,
      winner: forced === null ? match.winner : forced.winner,
      speed,
      activeUpgrades: [{ ...match.activeUpgrades[0] }, { ...match.activeUpgrades[1] }],
      drums: [match.battle.drums[0], match.battle.drums[1]],
    };
    return deepFreeze(snap);
  }

  /** Replaces the snapshot and notifies the listeners. */
  function publish(): void {
    snapshot = buildSnapshot();
    for (const listener of [...listeners]) listener();
  }

  function playSlot(slot: number): void {
    applyPick(match, slot);
    timerMs = 0;
    if (match.phase === 'battle') phase = 'intro';
  }

  // --- The steps from one phase to the next ---

  function openBattle(): void {
    phase = 'battle';
    timerMs = 0;
    tickAccMs = 0;
  }

  function closeBattle(): void {
    roundResult = outcomeOf(match);
    phase = 'roundEnd';
    timerMs = 0;
    tickAccMs = 0;
  }

  /** Returns whether a new round (with a new field) has begun. */
  function closeRound(): boolean {
    endRound(match);
    timerMs = 0;
    if (match.phase === 'finished') {
      phase = 'finished';
      return false;
    }
    phase = 'draft';
    roundResult = null;
    return true;
  }

  const session: GameSession = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get battle(): BattleState {
      return match.battle;
    },
    get picks(): readonly number[] {
      return [...match.picks];
    },

    play(slot) {
      if (phase !== 'draft' || currentPlayer(match) !== me || auto.due(match)) return;
      if (!Number.isInteger(slot) || slot < 0 || slot >= getOffer(match).slots.length) return;
      playSlot(slot);
      options.onPick?.([...match.picks], true);
      publish();
    },
    setSpeed(next) {
      if ((next !== 1 && next !== 2) || next === speed) return;
      speed = next;
      // The button in the battle changes the saved choice as well.
      useBattleSpeed.getState().setSpeed(next);
      publish();
    },

    advance(rawDt) {
      const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, MAX_FRAME_MS) : 0;
      events.length = 0;
      const frame: FrameInfo = { events, ticks: 0, alpha: 0, fieldReset: false };
      let changed = false;

      switch (phase) {
        case 'draft': {
          timerMs += dt;
          if (!auto.due(match)) break;
          const ready = auto.ready?.(match, timerMs) ?? true;
          if (ready && timerMs >= auto.delayMs) {
            playSlot(auto.slot(match));
            options.onPick?.([...match.picks], false);
            changed = true;
          }
          break;
        }
        case 'intro': {
          timerMs += dt;
          if (timerMs >= INTRO_MS) {
            openBattle();
            changed = true;
          }
          break;
        }
        case 'battle': {
          tickAccMs += dt * speed;
          const due = Math.floor(tickAccMs / TICK_MS);
          const ticks = Math.min(due, MAX_TICKS_PER_FRAME);
          // Whole ticks are consumed; beyond the cap they are dropped (no catching up).
          tickAccMs -= due * TICK_MS;
          const battle = match.battle;
          for (let i = 0; i < ticks && battle.result === null; i++) {
            stepTick(battle, events);
            frame.ticks++;
          }
          if (battle.result !== null) {
            closeBattle();
            changed = true;
          } else {
            frame.alpha = tickAccMs / TICK_MS;
          }
          break;
        }
        case 'roundEnd': {
          timerMs += dt;
          if (timerMs >= ROUND_END_MS) {
            frame.fieldReset = closeRound();
            changed = true;
          }
          break;
        }
        case 'finished':
          break;
      }

      if (changed) publish();
      return frame;
    },
  };

  snapshot = buildSnapshot();
  return {
    session,
    get match() {
      return match;
    },

    replace(next) {
      match = next;
      phase = phaseOf(match);
      roundResult = lastRound(match);
      forced = null;
      timerMs = 0;
      tickAccMs = 0;
      publish();
    },

    finish(winner) {
      forced = { winner, lives: shownLives() };
      phase = 'finished';
      publish();
    },

    skip(ms) {
      let left = ms;
      if (left <= 0 || phase === 'draft' || phase === 'finished') return;
      if (phase === 'intro') {
        const used = Math.min(left, INTRO_MS - timerMs);
        timerMs += used;
        left -= used;
        if (timerMs >= INTRO_MS) openBattle();
      }
      if (phase === 'battle') {
        const battle = match.battle;
        while (left >= TICK_MS && battle.result === null) {
          stepTick(battle);
          left -= TICK_MS;
        }
        if (battle.result !== null) closeBattle();
      }
      if (phase === 'roundEnd') {
        timerMs += left;
        if (timerMs >= ROUND_END_MS) closeRound();
      }
      publish();
    },

    untilNextDraft(ticks) {
      const battleMs = (n: number): number => (n * TICK_MS) / speed + ROUND_END_MS;
      switch (phase) {
        case 'draft':
          return INTRO_MS + battleMs(ticks);
        case 'intro':
          return INTRO_MS - timerMs + battleMs(ticks);
        case 'battle':
          return battleMs(ticks - match.battle.tick);
        case 'roundEnd':
          return ROUND_END_MS - timerMs;
        case 'finished':
          return 0;
      }
    },
  };
}
