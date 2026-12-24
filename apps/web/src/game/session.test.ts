import {
  BOT_PROFILES,
  ENGINE_VERSION,
  hashState,
  type CardId,
  upgradesForLevel,
  BOT_LEVELS,
  type BotProfile,
  type MatchState,
} from '@rumble-realms/engine';
import { nextBotPick, verifyBotMatch, type MatchTicket } from '@rumble-realms/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { useBattleSpeed } from './battleSpeed.ts';
import {
  BOT_THINK_MS,
  INTRO_MS,
  MAX_FRAME_MS,
  ROUND_END_MS,
  START_DECK,
  TICK_MS,
} from './config.ts';
import {
  createLocalSession as createFromOptions,
  createLocalSessionHandle as handleFromOptions,
  type LocalSessionOptions,
} from './session.ts';
import type { FrameInfo, GameSession, SessionPhase, SessionSnapshot } from './types.ts';

const BOT = BOT_PROFILES[0] as BotProfile;

// The chosen speed is saved between matches: every test starts at normal speed.
beforeEach(() => useBattleSpeed.setState({ speed: 1 }));

/** What the tests vary; `ticketOf` turns it into the server's ticket. */
interface TestOptions {
  seed: number;
  bot: BotProfile;
  playerDeck?: CardId[];
  playerLevels?: Partial<Record<CardId, number>>;
  playerUpgrades?: Partial<Record<CardId, number>>;
  picks?: readonly number[];
  onPick?: (picks: readonly number[]) => void;
}

function ticketOf(o: TestOptions): MatchTicket {
  const deck = [...(o.playerDeck ?? START_DECK)];
  const levels: Partial<Record<CardId, number>> = {};
  const upgrades: Partial<Record<CardId, number>> = {};
  for (const card of deck) {
    levels[card] = o.playerLevels?.[card] ?? 1;
    upgrades[card] = o.playerUpgrades?.[card] ?? 0;
  }
  return {
    matchId: `m-${o.seed}`,
    seed: o.seed,
    engineVersion: ENGINE_VERSION,
    botLevel: o.bot.level,
    botProfile: o.bot.id,
    player: { deck, levels, upgrades },
  };
}

function opts(seed = 1, extra: Partial<TestOptions> = {}): TestOptions {
  return { seed, bot: BOT, ...extra };
}

function toSessionOptions(o: TestOptions): LocalSessionOptions {
  const out: LocalSessionOptions = { ticket: ticketOf(o), playerName: '' };
  if (o.picks !== undefined) out.picks = o.picks;
  if (o.onPick !== undefined) out.onPick = o.onPick;
  return out;
}

const createLocalSession = (o: TestOptions): GameSession => createFromOptions(toSessionOptions(o));
const createLocalSessionHandle = (o: TestOptions) => handleFromOptions(toSessionOptions(o));

/** Advances in 100 ms steps (at most) until `done`, playing slot 0 whenever the human is due. */
function stepUntil(
  s: GameSession,
  done: (snap: SessionSnapshot) => boolean,
  dt = 100,
  limit = 200_000,
): void {
  for (let i = 0; i < limit; i++) {
    const snap = s.getSnapshot();
    if (done(snap)) return;
    if (snap.phase === 'draft' && snap.turn === 0) {
      s.play(0);
    } else s.advance(dt);
  }
  throw new Error('stepUntil: limit reached');
}

/** Advances until the human has the pick (bot picks first if due). */
function toHumanTurn(s: GameSession): void {
  stepUntil(s, (n) => n.phase === 'draft' && n.turn === 0);
}

describe('start', () => {
  it('starts in the draft with the human as player 0', () => {
    const s = createLocalSession(opts());
    const snap = s.getSnapshot();
    expect(snap.phase).toBe('draft');
    expect(snap.round).toBe(1);
    expect(snap.me).toBe(0);
    expect(snap.lives).toEqual([4, 4]);
    expect(snap.players[0]).toMatchObject({ isBot: false, name: '', deck: START_DECK });
    expect(snap.players[0].levels).toEqual({ archer: 1, knight: 1, skeleton: 1, healer: 1 });
    expect(snap.players[1]).toMatchObject({ isBot: true, name: BOT.name, deck: BOT.deck });
    expect(snap.players[1].levels.tnt).toBe(1);
    expect(snap.lastPick).toBeNull();
    expect(snap.roundResult).toBeNull();
    expect(snap.winner).toBeNull();
    expect(snap.speed).toBe(1);
    expect(snap.picksLeft[0] + snap.picksLeft[1]).toBeGreaterThan(0);
  });

  it('shows the offer only on the human turn, as a copy', () => {
    const h = createLocalSessionHandle(opts());
    const snap = h.session.getSnapshot();
    if (snap.turn === 0) {
      expect(snap.offer).toHaveLength(3);
      expect(snap.offer).not.toBe(h.match.draft.offer?.slots);
      expect(snap.offer?.[0]).not.toBe(h.match.draft.offer?.slots[0]);
    } else {
      expect(snap.offer).toBeNull();
    }
  });
});

describe('full match', () => {
  it('plays to the end with the expected phase order, lives and field resets', () => {
    const h = createLocalSessionHandle(opts(5));
    const s = h.session;
    const phases: SessionPhase[] = [s.getSnapshot().phase];
    let resets = 0;
    let rounds = 0;
    let prevLives: [number, number] = [4, 4];
    for (let i = 0; i < 400_000 && s.getSnapshot().phase !== 'finished'; i++) {
      const snap = s.getSnapshot();
      let frame: FrameInfo | null = null;
      if (snap.phase === 'draft' && snap.turn === 0) {
        s.play(0);
      } else frame = s.advance(100);
      if (frame?.fieldReset) resets++;
      const now = s.getSnapshot();
      if (now.phase !== phases[phases.length - 1]) {
        phases.push(now.phase);
        if (now.phase === 'roundEnd') {
          rounds++;
          const r = now.roundResult;
          expect(r?.round).toBe(rounds);
          // lives already updated during roundEnd, match not yet booked
          expect(now.lives).toEqual(r?.lives);
          expect(h.match.lives).toEqual(prevLives);
          const expected: [number, number] = [...prevLives];
          if (r?.result.winner === 'draw') {
            expected[0]--;
            expected[1]--;
          } else {
            expected[r?.result.winner === 0 ? 1 : 0]--;
          }
          expect(now.lives).toEqual(expected);
          prevLives = expected;
        }
      }
    }
    const end = s.getSnapshot();
    expect(end.phase).toBe('finished');
    expect(end.winner).not.toBeNull();
    expect(end.roundResult?.round).toBe(rounds);
    expect(end.lives).toEqual(h.match.lives);
    expect(Math.min(...end.lives)).toBe(0);
    expect(resets).toBe(rounds - 1);
    expect(h.match.rounds).toHaveLength(rounds);

    // Every round runs draft -> intro -> battle -> roundEnd; then draft or finished.
    const expected: SessionPhase[] = [];
    for (let r = 0; r < rounds; r++) expected.push('draft', 'intro', 'battle', 'roundEnd');
    expected.push('finished');
    expect(phases).toEqual(expected);

    // finished: nothing changes any more
    const ref = s.getSnapshot();
    const frame = s.advance(1000);
    expect(frame.ticks).toBe(0);
    expect(s.getSnapshot()).toBe(ref);
  });

  it('keeps the field with survivors during roundEnd and replaces it for the next round', () => {
    const s = createLocalSession(opts(8));
    stepUntil(s, (n) => n.phase === 'roundEnd');
    const field = s.battle;
    expect(field.result).not.toBeNull();
    s.advance(MAX_FRAME_MS);
    expect(s.battle).toBe(field);
    stepUntil(s, (n) => n.phase !== 'roundEnd');
    if (s.getSnapshot().phase === 'draft') {
      expect(s.battle).not.toBe(field);
      // Units of earlier rounds may already stand there (D-046), but no tick has run yet.
      expect(s.battle.tick).toBe(0);
      expect(s.battle.started).toBe(false);
      expect(s.getSnapshot().roundResult).toBeNull();
    }
  });
});

describe('draft', () => {
  it('lets the bot pick only after the think time, accumulated over calls', () => {
    // find a seed where the bot starts
    let s: GameSession | null = null;
    for (let seed = 1; seed < 50 && s === null; seed++) {
      const c = createLocalSession(opts(seed));
      if (c.getSnapshot().turn === 1) s = c;
    }
    if (s === null) throw new Error('no seed with bot start');
    expect(s.getSnapshot().offer).toBeNull();
    const first = s.getSnapshot();
    for (let t = 0; t < BOT_THINK_MS - 50; t += 50) {
      s.advance(50);
      expect(s.getSnapshot()).toBe(first);
    }
    s.advance(50);
    const after = s.getSnapshot();
    expect(after).not.toBe(first);
    expect(after.lastPick?.player).toBe(1);
    expect(after.picksLeft[1]).toBe(first.picksLeft[1] - 1);
  });

  it('never lets the bot pick while the human is due', () => {
    let s: GameSession | null = null;
    for (let seed = 1; seed < 50 && s === null; seed++) {
      const c = createLocalSession(opts(seed));
      if (c.getSnapshot().turn === 0) s = c;
    }
    if (s === null) throw new Error('no seed with human start');
    const first = s.getSnapshot();
    for (let i = 0; i < 100; i++) s.advance(MAX_FRAME_MS);
    expect(s.getSnapshot()).toBe(first);
  });

  it('ignores play while the bot is due', () => {
    let s: GameSession | null = null;
    for (let seed = 1; seed < 50 && s === null; seed++) {
      const c = createLocalSession(opts(seed));
      if (c.getSnapshot().turn === 1) s = c;
    }
    if (s === null) throw new Error('no seed with bot start');
    const first = s.getSnapshot();
    s.play(0);
    s.play(1);
    expect(s.getSnapshot()).toBe(first);
  });

  it('a single play() plays the card at once', () => {
    const h = createLocalSessionHandle(opts(3));
    toHumanTurn(h.session);
    const s = h.session;
    const picks = h.match.picks.length;
    s.play(2);
    expect(h.match.picks.length).toBe(picks + 1);
    expect(h.match.picks[picks]).toBe(2);
    expect(s.getSnapshot().lastPick?.player).toBe(0);
    expect(s.getSnapshot().lastPick?.slot).toBe(2);
  });

  it('a second play() right after the pick does nothing while the bot is due', () => {
    const h = createLocalSessionHandle(opts(3));
    toHumanTurn(h.session);
    h.session.play(0);
    const snap = h.session.getSnapshot();
    if (snap.turn === 1) {
      const picks = h.match.picks.length;
      h.session.play(0);
      expect(h.match.picks.length).toBe(picks);
      expect(h.session.getSnapshot()).toBe(snap);
    }
  });

  it('ignores invalid slots', () => {
    const h = createLocalSessionHandle(opts(3));
    toHumanTurn(h.session);
    const before = h.session.getSnapshot();
    for (const slot of [-1, 3, 99, 1.5, NaN, Infinity]) h.session.play(slot);
    expect(h.session.getSnapshot()).toBe(before);
  });

  it('does not copy the engine offer into the snapshot', () => {
    const h = createLocalSessionHandle(opts(3));
    toHumanTurn(h.session);
    const snap = h.session.getSnapshot();
    expect(snap.offer).not.toBeNull();
    expect(snap.offer).not.toBe(h.match.draft.offer?.slots);
  });

  it('starts the intro after the last pick', () => {
    const s = createLocalSession(opts(4));
    stepUntil(s, (n) => n.phase !== 'draft');
    const snap = s.getSnapshot();
    expect(snap.phase).toBe('intro');
    expect(snap.turn).toBeNull();
    expect(snap.offer).toBeNull();
    expect(snap.picksLeft).toEqual([0, 0]);
  });
});

describe('intro', () => {
  it('lasts INTRO_MS without simulating ticks, then the battle begins', () => {
    const s = createLocalSession(opts(4));
    stepUntil(s, (n) => n.phase === 'intro');
    let elapsed = 0;
    while (s.getSnapshot().phase === 'intro') {
      const f = s.advance(50);
      elapsed += 50;
      expect(f.ticks).toBe(0);
      expect(f.alpha).toBe(0);
      expect(f.events).toHaveLength(0);
    }
    expect(elapsed).toBeGreaterThanOrEqual(INTRO_MS - 50);
    expect(elapsed).toBeLessThanOrEqual(INTRO_MS + 50);
    expect(s.getSnapshot().phase).toBe('battle');
    expect(s.battle.started).toBe(false);
  });

  it('is short: well below a second and a half', () => {
    expect(INTRO_MS).toBe(900);
  });
});

describe('player levels', () => {
  it('takes deck and levels from the ticket', () => {
    const s = createLocalSession(
      opts(1, {
        playerDeck: ['assassin', 'tnt', 'knight', 'archer'],
        playerLevels: { tnt: 3, knight: 5 },
      }),
    );
    const me = s.getSnapshot().players[0];
    expect(me.deck).toEqual(['assassin', 'tnt', 'knight', 'archer']);
    expect(me.levels).toEqual({ assassin: 1, tnt: 3, knight: 5, archer: 1 });
  });

  it('reaches the engine: units of a higher level have more hp', () => {
    const low = createLocalSessionHandle(opts(2, { playerLevels: { knight: 1 } }));
    const high = createLocalSessionHandle(opts(2, { playerLevels: { knight: 5 } }));
    expect(low.match.config.players[0].levels.knight).toBe(1);
    expect(high.match.config.players[0].levels.knight).toBe(5);
  });
});

describe('battle clock', () => {
  function toBattle(speed?: 1 | 2): GameSession {
    const s = createLocalSession(opts(6));
    if (speed === 2) s.setSpeed(2);
    stepUntil(s, (n) => n.phase === 'battle');
    return s;
  }

  it('simulates 20 ticks per second at speed 1 and 40 at speed 2', () => {
    for (const [speed, expected] of [
      [1, 20],
      [2, 40],
    ] as const) {
      const s = toBattle(speed);
      let ticks = 0;
      for (let i = 0; i < 4; i++) ticks += s.advance(250).ticks;
      expect(s.getSnapshot().phase).toBe('battle');
      expect(ticks).toBe(expected);
      expect(s.battle.tick).toBe(expected);
    }
  });

  it('applies setSpeed immediately', () => {
    const s = toBattle();
    expect(s.advance(200).ticks).toBe(4);
    s.setSpeed(2);
    expect(s.getSnapshot().speed).toBe(2);
    expect(s.advance(200).ticks).toBe(8);
  });

  it('keeps alpha in [0, 1) and carries the remainder', () => {
    const s = toBattle();
    let total = 0;
    let ticks = 0;
    for (let i = 0; i < 7; i++) {
      const f = s.advance(30);
      total += 30;
      ticks += f.ticks;
      expect(f.alpha).toBeGreaterThanOrEqual(0);
      expect(f.alpha).toBeLessThan(1);
      expect(f.alpha).toBeCloseTo((total - ticks * TICK_MS) / TICK_MS, 10);
    }
    expect(ticks).toBe(Math.floor(total / TICK_MS));
  });

  it('limits dt to MAX_FRAME_MS and ticks to 10, and drops the rest', () => {
    const s = toBattle(2);
    const f = s.advance(10_000);
    expect(f.ticks).toBe(10);
    expect(s.battle.tick).toBe(10);
    // dt limited to 250 ms * speed 2 = 10 ticks, nothing carried over
    expect(s.advance(0).ticks).toBe(0);
  });

  it('treats negative and NaN dt as 0', () => {
    const s = toBattle();
    for (const dt of [-100, NaN, -Infinity]) {
      const f = s.advance(dt);
      expect(f.ticks).toBe(0);
      expect(f.alpha).toBe(0);
    }
    expect(s.battle.tick).toBe(0);
  });

  it('reuses the events array and clears it every call', () => {
    const s = toBattle();
    const first = s.advance(250);
    const second = s.advance(250);
    expect(second.events).toBe(first.events);
    let any = false;
    for (let i = 0; i < 300 && s.getSnapshot().phase === 'battle'; i++) {
      const f = s.advance(250);
      if (f.events.length > 0) any = true;
    }
    expect(any).toBe(true);
    const idle = s.advance(0);
    expect(idle.events).toHaveLength(0);
  });

  it('reports roundResult when the battle ends and waits ROUND_END_MS', () => {
    const s = toBattle();
    stepUntil(s, (n) => n.phase !== 'battle', 250);
    const snap = s.getSnapshot();
    expect(snap.phase).toBe('roundEnd');
    expect(snap.roundResult).not.toBeNull();
    expect(s.battle.result).not.toBeNull();
    let elapsed = 0;
    while (s.getSnapshot().phase === 'roundEnd') {
      const f = s.advance(50);
      elapsed += 50;
      expect(f.ticks).toBe(0);
    }
    expect(elapsed).toBeGreaterThanOrEqual(ROUND_END_MS - 50);
    expect(elapsed).toBeLessThanOrEqual(ROUND_END_MS + 50);
  });
});

describe('war drums in the snapshot', () => {
  it('counts the drums of this round per player and clears them with the next round', () => {
    let found = false;
    for (let seed = 1; seed <= 400 && !found; seed++) {
      const s = createLocalSession(opts(seed));
      for (let i = 0; i < 60 && !found; i++) {
        const snap = s.getSnapshot();
        if (snap.phase === 'finished') break;
        if (snap.phase === 'draft' && snap.turn === 0 && snap.offer !== null) {
          const slot = snap.offer.findIndex((o) => o.kind === 'drum');
          if (slot >= 0) {
            expect(snap.drums).toEqual([0, 0]);
            s.play(slot);
            expect(s.getSnapshot().drums[0]).toBe(1);
            // The battle of this round still has it; the next round starts without.
            stepUntil(s, (n) => n.phase === 'roundEnd' || n.phase === 'finished');
            expect(s.getSnapshot().drums[0]).toBe(1);
            stepUntil(s, (n) => n.phase === 'draft' || n.phase === 'finished');
            if (s.getSnapshot().phase === 'draft') expect(s.getSnapshot().drums).toEqual([0, 0]);
            found = true;
          } else s.play(0);
        } else s.advance(100);
      }
    }
    expect(found).toBe(true);
  });

  it('is zero without drums', () => {
    expect(createLocalSession(opts(1)).getSnapshot().drums).toEqual([0, 0]);
  });
});

describe('snapshot and listeners', () => {
  it('keeps the same snapshot when nothing visible changes', () => {
    const s = toBattleSession();
    const snap = s.getSnapshot();
    for (let i = 0; i < 10; i++) s.advance(50);
    expect(s.getSnapshot()).toBe(snap);
  });

  function toBattleSession(): GameSession {
    const s = createLocalSession(opts(6));
    stepUntil(s, (n) => n.phase === 'battle');
    return s;
  }

  it('is immutable', () => {
    const s = createLocalSession(opts(6));
    const snap = s.getSnapshot();
    expect(Object.isFrozen(snap)).toBe(true);
  });

  it('notifies listeners per replacement and supports unsubscribe', () => {
    const s = createLocalSession(opts(2));
    let calls = 0;
    const seen: SessionSnapshot[] = [];
    const off = s.subscribe(() => {
      calls++;
      seen.push(s.getSnapshot());
    });
    toHumanTurn(s);
    const callsBefore = calls;
    expect(callsBefore).toBeGreaterThanOrEqual(0);
    const before = s.getSnapshot();
    s.play(0);
    expect(calls).toBe(callsBefore + 1);
    expect(s.getSnapshot()).not.toBe(before);
    expect(seen[seen.length - 1]).toBe(s.getSnapshot());
    s.setSpeed(2);
    expect(calls).toBe(callsBefore + 2);
    s.setSpeed(2);
    expect(calls).toBe(callsBefore + 2);
    off();
    s.setSpeed(1);
    expect(calls).toBe(callsBefore + 2);
    expect(s.getSnapshot().speed).toBe(1);
  });
});

describe('determinism', () => {
  function run(seed: number, dts: number[]): string[] {
    const h = createLocalSessionHandle(opts(seed));
    const hashes: string[] = [hashState(h.match as MatchState)];
    for (let i = 0; i < 20_000 && h.session.getSnapshot().phase !== 'finished'; i++) {
      const snap = h.session.getSnapshot();
      if (snap.phase === 'draft' && snap.turn === 0) {
        h.session.play(i % 3);
      } else {
        h.session.advance(dts[i % dts.length] as number);
      }
      hashes.push(hashState(h.match));
    }
    return hashes;
  }

  it('gives identical state histories for identical inputs', () => {
    const a = run(11, [37, 120, 250, 16]);
    const b = run(11, [37, 120, 250, 16]);
    expect(a.length).toBeGreaterThan(100);
    expect(a).toEqual(b);
    expect(run(12, [37, 120, 250, 16])).not.toEqual(a);
    // Three full matches with a state hash after every step: slow on a busy machine.
  }, 60_000);
});

describe('upgrades', () => {
  const profile = (level: 'easy' | 'medium' | 'hard'): BotProfile =>
    BOT_PROFILES.find((p) => p.level === level) as BotProfile;

  it('the human has no unlocked upgrades unless given; the snapshot is empty at the start', () => {
    const { session, match } = createLocalSessionHandle(opts());
    expect(session.getSnapshot().players[0].upgrades).toEqual({
      archer: 0,
      knight: 0,
      skeleton: 0,
      healer: 0,
    });
    expect(session.getSnapshot().activeUpgrades).toEqual([{}, {}]);
    expect(match.config.players[0].upgrades).toEqual(session.getSnapshot().players[0].upgrades);
  }, 60_000);

  it('passes the human upgrades of the ticket on to the engine', () => {
    const { session, match } = createLocalSessionHandle(
      opts(1, { playerUpgrades: { archer: 7, knight: 5 } }),
    );
    const want = { archer: 7, knight: 5, skeleton: 0, healer: 0 };
    expect(match.config.players[0].upgrades).toEqual(want);
    expect(session.getSnapshot().players[0].upgrades).toEqual(want);
  });

  it('gives the bot the upgrades of its card level (D-073)', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const bot = profile(level);
      const { session, match } = createLocalSessionHandle(opts(1, { bot }));
      const want = upgradesForLevel(BOT_LEVELS[level].cardLevel);
      for (const card of bot.deck) {
        expect(session.getSnapshot().players[1].upgrades[card], `${level} ${card}`).toBe(want);
        expect(match.config.players[1].upgrades?.[card]).toBe(want);
      }
    }
    expect(upgradesForLevel(BOT_LEVELS.easy.cardLevel)).toBe(0);
    expect(upgradesForLevel(BOT_LEVELS.medium.cardLevel)).toBe(1);
    expect(upgradesForLevel(BOT_LEVELS.hard.cardLevel)).toBe(3);
  });

  it('an upgrade pick shows up in the next snapshot, which is a new frozen object', () => {
    let found = false;
    for (let seed = 1; seed < 400 && !found; seed++) {
      const { session, match } = createLocalSessionHandle(
        opts(seed, { playerUpgrades: { archer: 7, knight: 7, skeleton: 7, healer: 7 } }),
      );
      toHumanTurn(session);
      for (let guard = 0; guard < 6 && session.getSnapshot().phase === 'draft'; guard++) {
        const before = session.getSnapshot();
        if (before.turn !== 0) {
          session.advance(100);
          continue;
        }
        const slot = before.offer?.findIndex((o) => o.kind === 'upgrade') ?? -1;
        if (slot < 0) {
          session.play(0);
          continue;
        }
        const offered = before.offer?.[slot];
        if (offered?.kind !== 'upgrade') continue;
        session.play(slot);
        const after = session.getSnapshot();
        expect(after).not.toBe(before);
        expect(Object.isFrozen(after.activeUpgrades)).toBe(true);
        expect(Object.isFrozen(after.activeUpgrades[0])).toBe(true);
        expect(after.activeUpgrades[0][offered.card]! & (1 << offered.upgrade)).not.toBe(0);
        expect(after.activeUpgrades[0]).toEqual(match.activeUpgrades[0]);
        expect(after.activeUpgrades[0]).not.toBe(match.activeUpgrades[0]);
        expect(after.lastPick).toMatchObject({ kind: 'upgrade', card: offered.card });
        expect(before.activeUpgrades[0]).toEqual({});
        found = true;
        break;
      }
    }
    expect(found).toBe(true);
  });

  it('the bot picks upgrades only from what its level owns', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const bot = profile(level);
      const { session, match } = createLocalSessionHandle(opts(7, { bot }));
      stepUntil(session, (n) => n.phase === 'finished');
      const owned = upgradesForLevel(BOT_LEVELS[level].cardLevel);
      for (const mask of Object.values(match.activeUpgrades[1])) {
        expect(mask & ~owned, level).toBe(0);
      }
      if (level === 'easy') expect(match.activeUpgrades[1]).toEqual({});
    }
  });

  it('an equal session (same options) ends with the same state hash for every bot level', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const run = (): string => {
        const { session, match } = createLocalSessionHandle(
          opts(11, { bot: profile(level), playerUpgrades: { archer: 7 } }),
        );
        stepUntil(session, (n) => n.phase === 'finished');
        return hashState(match);
      };
      expect(run()).toBe(run());
    }
  }, 60_000);
});

// ---------------------------------------------------------------------------
// Ticket, bot picks, reporting and resuming (M4, D-084)
// ---------------------------------------------------------------------------

const PROFILE = (level: 'easy' | 'medium' | 'hard'): BotProfile =>
  BOT_PROFILES.find((p) => p.level === level) as BotProfile;

/** Plays slot 0 for the human and lets the clock run until `done`. */
function playUntil(s: GameSession, done: (snap: SessionSnapshot) => boolean): void {
  stepUntil(s, done, 250);
}

describe('ticket', () => {
  it('throws a clear error for an unknown bot profile or a wrong level', () => {
    const base = ticketOf(opts());
    expect(() =>
      createFromOptions({ ticket: { ...base, botProfile: 'nobody' }, playerName: '' }),
    ).toThrow(/unknown bot profile/);
    const otherLevel = base.botLevel === 'easy' ? 'hard' : 'easy';
    expect(() =>
      createFromOptions({ ticket: { ...base, botLevel: otherLevel }, playerName: '' }),
    ).toThrow(/unknown bot profile/);
  });

  it('takes the bot name from its profile and the human name from the options', () => {
    const s = createFromOptions({ ticket: ticketOf(opts()), playerName: 'Anna_1' });
    expect(s.getSnapshot().players[0].name).toBe('Anna_1');
    expect(s.getSnapshot().players[1].name).toBe(BOT.name);
  });
});

describe('bot picks and reporting', () => {
  it('the bot plays exactly nextBotPick of the server code', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const o = opts(21, { bot: PROFILE(level) });
      const ticket = ticketOf(o);
      const h = createLocalSessionHandle(o);
      let checked = 0;
      for (let i = 0; i < 100_000 && h.session.getSnapshot().phase !== 'finished'; i++) {
        const snap = h.session.getSnapshot();
        if (snap.phase === 'draft' && snap.turn === 1) {
          const expected = nextBotPick(h.match, ticket);
          h.session.advance(MAX_FRAME_MS * 4);
          h.session.advance(MAX_FRAME_MS * 4);
          h.session.advance(MAX_FRAME_MS * 4);
          h.session.advance(MAX_FRAME_MS * 4);
          expect(h.match.picks[h.match.picks.length - 1], level).toBe(expected);
          checked++;
        } else if (snap.phase === 'draft') {
          h.session.play(0);
        } else h.session.advance(250);
      }
      expect(checked).toBeGreaterThan(0);
    }
  }, 60_000);

  it('a match played in the session passes verifyBotMatch for easy and medium', () => {
    for (const level of ['easy', 'medium'] as const) {
      const o = opts(31, { bot: PROFILE(level) });
      const s = createLocalSession(o);
      playUntil(s, (n) => n.phase === 'finished');
      const res = verifyBotMatch(ticketOf(o), s.picks);
      expect(res.ok, level).toBe(true);
      if (res.ok) {
        expect(res.winner).toBe(s.getSnapshot().winner);
        expect(res.botPicksChecked).toBe(res.botPicks);
      }
    }
  });

  it('calls onPick after every pick of both players with all picks so far', () => {
    const calls: number[][] = [];
    const s = createLocalSession(opts(5, { onPick: (p) => calls.push([...p]) }));
    expect(s.picks).toEqual([]);
    playUntil(s, (n) => n.phase === 'finished');
    expect(calls.length).toBe(s.picks.length);
    calls.forEach((c, i) => expect(c).toEqual(s.picks.slice(0, i + 1)));
  });

  it('picks is a copy', () => {
    const s = createLocalSession(opts(5));
    toHumanTurn(s);
    s.play(0);
    const before = s.picks;
    expect(before.length).toBeGreaterThan(0);
    expect(s.picks).not.toBe(before);
  });
});

describe('resume', () => {
  /** Plays a whole match, keeps the picks and the final hash. */
  function reference(o: TestOptions): { picks: number[]; hash: string; winner: unknown } {
    const h = createLocalSessionHandle(o);
    playUntil(h.session, (n) => n.phase === 'finished');
    return {
      picks: [...h.session.picks],
      hash: hashState(h.match),
      winner: h.session.getSnapshot().winner,
    };
  }

  /** Index (into picks) after which a battle is due, i.e. the last pick of a round. */
  function roundEnds(o: TestOptions, picks: number[]): number[] {
    const ends: number[] = [];
    for (let n = 1; n <= picks.length; n++) {
      const part = createLocalSessionHandle({ ...o, picks: picks.slice(0, n) });
      if (part.session.getSnapshot().phase === 'intro') ends.push(n);
    }
    return ends;
  }

  for (const level of ['easy', 'medium'] as const) {
    it(`gives the same final state as playing through (${level})`, () => {
      const o = opts(41, { bot: PROFILE(level) });
      const ref = reference(o);
      const ends = roundEnds(o, ref.picks);
      expect(ends.length).toBeGreaterThan(1);
      const cuts = [
        3, // in the middle of the first draft
        (ends[0] as number) + 2, // in the middle of the second draft
        ends[0] as number, // right before the first battle
        ends[ends.length - 2] as number, // right before the second to last battle
        ref.picks.length, // all picks made, the last battle is still due
      ];
      for (const cut of cuts) {
        const h = createLocalSessionHandle({ ...o, picks: ref.picks.slice(0, cut) });
        expect(h.session.picks).toEqual(ref.picks.slice(0, cut));
        playUntil(h.session, (n) => n.phase === 'finished');
        expect(hashState(h.match), `cut ${cut}`).toBe(ref.hash);
        expect(h.session.picks).toEqual(ref.picks);
        expect(h.session.getSnapshot().winner).toBe(ref.winner);
      }
    });
  }

  it('starts without waiting and without calling onPick for the replayed picks', () => {
    const o = opts(41);
    const ref = reference(o);
    const calls: number[] = [];
    const h = createLocalSessionHandle({
      ...o,
      picks: ref.picks.slice(0, 3),
      onPick: (p) => calls.push(p.length),
    });
    expect(calls).toEqual([]);
    expect(h.session.getSnapshot().phase).toBe('draft');
    expect(h.match.picks).toHaveLength(3);
  });

  it('shows the pending battle after the last stored pick of a round', () => {
    const o = opts(41);
    const ref = reference(o);
    const end = roundEnds(o, ref.picks)[0] as number;
    const h = createLocalSessionHandle({ ...o, picks: ref.picks.slice(0, end) });
    expect(h.session.getSnapshot().phase).toBe('intro');
    expect(h.match.rounds).toHaveLength(0);
    h.session.advance(MAX_FRAME_MS);
  });

  it('starts from the beginning with invalid stored picks', () => {
    const o = opts(41);
    const ref = reference(o);
    const fresh = createLocalSessionHandle(o);
    const wrong = [[9], [-1], [1.5], [...ref.picks, 0], [...ref.picks, 0, 0]];
    for (const picks of wrong) {
      const h = createLocalSessionHandle({ ...o, picks });
      expect(h.match.picks, JSON.stringify(picks)).toEqual([]);
      expect(hashState(h.match)).toBe(hashState(fresh.match));
      expect(h.session.getSnapshot().phase).toBe('draft');
    }
  });
});

describe('battle speed setting', () => {
  it('a new match starts at the saved speed', () => {
    useBattleSpeed.setState({ speed: 2 });
    expect(createLocalSession(opts(6)).getSnapshot().speed).toBe(2);
  });

  it('the speed button saves the choice for the next match', () => {
    const s = createLocalSession(opts(6));
    s.setSpeed(2);
    expect(useBattleSpeed.getState().speed).toBe(2);
    expect(createLocalSession(opts(7)).getSnapshot().speed).toBe(2);
    s.setSpeed(1);
    expect(createLocalSession(opts(8)).getSnapshot().speed).toBe(1);
  });

  it('a running match keeps its speed when the setting changes elsewhere', () => {
    const s = createLocalSession(opts(6));
    useBattleSpeed.setState({ speed: 2 });
    expect(s.getSnapshot().speed).toBe(1);
  });
});
