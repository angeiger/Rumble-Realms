import { ENGINE_VERSION, hashState, seedRng, nextInt } from '@rumble-realms/engine';
import { randomConfig } from '@rumble-realms/engine';
import {
  battleDisplayMs,
  onlineConfigOf,
  replayOnline,
  type OnlineTicket,
} from '@rumble-realms/shared';
import { describe, expect, it, vi } from 'vitest';
import { REMOTE_PICK_MS } from './config.ts';
import { createOnlineSessionHandle, type OnlineSessionHandle } from './onlineSession.ts';
import type { SessionPhase } from './types.ts';

function ticketOf(seed: number, me: 0 | 1 = 0): OnlineTicket {
  const cfg = randomConfig(seedRng(seed, 1));
  return {
    matchId: `m-${seed}`,
    kind: 'friendly',
    seed: cfg.seed,
    engineVersion: ENGINE_VERSION,
    players: cfg.players,
    names: ['Anna', 'Ben'],
    me,
  };
}

/** A valid list of picks: up to `max`, or the whole match. */
function picksOf(ticket: OnlineTicket, max = Infinity): number[] {
  const rng = seedRng(ticket.seed, 9);
  const picks: number[] = [];
  const { state } = replayOnline(onlineConfigOf(ticket), []);
  while (state.phase === 'draft' && picks.length < max) {
    picks.push(nextInt(rng, 3));
    const next = replayOnline(onlineConfigOf(ticket), picks);
    if (next.state.phase !== 'draft') break;
  }
  return picks;
}

const phase = (h: OnlineSessionHandle): SessionPhase => h.session.getSnapshot().phase;

function runTo(h: OnlineSessionHandle, done: () => boolean, dt = 200): void {
  for (let i = 0; i < 100_000; i++) {
    if (done()) return;
    h.session.advance(dt);
  }
  throw new Error('runTo: limit reached');
}

/** The seat that starts, so that a test can take the side it needs. */
function firstSeat(seed: number): 0 | 1 {
  return createOnlineSessionHandle({ ticket: ticketOf(seed) }).due as 0 | 1;
}

describe('online session', () => {
  it('two apps connected only through sync play the same match to the same end', () => {
    const list: number[] = [];
    const sent: number[] = [];
    const make = (me: 0 | 1) =>
      createOnlineSessionHandle({
        ticket: ticketOf(11, me),
        onPick: (index, slot) => {
          expect(index).toBe(list.length);
          list.push(slot);
          sent.push(me);
        },
      });
    const apps = [make(0), make(1)] as const;
    const rng = seedRng(5, 5);
    let steps = 0;
    while (apps.some((a) => phase(a) !== 'finished')) {
      if (++steps > 100_000) throw new Error('no end');
      for (const app of apps) {
        const snap = app.session.getSnapshot();
        expect(snap.offer === null).toBe(snap.turn !== snap.me);
        if (snap.offer !== null) app.session.play(nextInt(rng, 3));
        app.session.advance(snap.me === 0 ? 200 : 130); // different frame rates
        app.session.sync(list);
      }
    }
    expect(new Set(sent)).toEqual(new Set([0, 1]));
    const truth = replayOnline(onlineConfigOf(ticketOf(11)), list).state;
    for (const app of apps) {
      expect(hashState(app.match)).toBe(hashState(truth));
      expect(app.session.getSnapshot().winner).toBe(truth.winner);
      expect(app.complete).toBe(true);
    }
  });

  it('names and side come from the ticket', () => {
    const snap = createOnlineSessionHandle({ ticket: ticketOf(1, 1) }).session.getSnapshot();
    expect(snap.me).toBe(1);
    expect(snap.players.map((p) => p.name)).toEqual(['Anna', 'Ben']);
    expect(snap.players.every((p) => !p.isBot)).toBe(true);
  });

  it('an own pick is played at once and reported with its number', () => {
    const onPick = vi.fn();
    const h = createOnlineSessionHandle({ ticket: ticketOf(2, firstSeat(2)), onPick });
    h.session.play(7);
    expect(onPick).not.toHaveBeenCalled();
    h.session.play(1);
    expect(h.session.picks).toEqual([1]);
    expect(onPick.mock.calls).toEqual([[0, 1]]);
    h.session.play(1); // the opponent is due
    expect(h.session.picks).toEqual([1]);
  });

  it('shows a pick of the opponent after a short pause', () => {
    const other = firstSeat(3) === 0 ? 1 : 0;
    const onPick = vi.fn();
    const h = createOnlineSessionHandle({ ticket: ticketOf(3, other), onPick });
    h.session.sync([2]);
    expect(h.session.picks).toEqual([]);
    runTo(h, () => h.session.picks.length === 1, REMOTE_PICK_MS / 4);
    expect(h.session.picks).toEqual([2]);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('ignores repeated and older lists', () => {
    const ticket = ticketOf(4);
    const picks = picksOf(ticket, 4);
    const h = createOnlineSessionHandle({ ticket });
    h.session.sync(picks);
    h.session.sync(picks.slice(0, 2));
    h.session.sync(picks);
    runTo(h, () => h.session.picks.length === 4);
    for (let i = 0; i < 20; i++) h.session.advance(200);
    expect(h.session.picks).toEqual(picks);
  });

  it('queues picks that arrive during the battle', () => {
    const ticket = ticketOf(6);
    const picks = picksOf(ticket, 8);
    const h = createOnlineSessionHandle({ ticket });
    h.session.sync(picks.slice(0, 6));
    runTo(h, () => phase(h) === 'battle');
    h.session.sync(picks);
    expect(phase(h)).toBe('battle');
    expect(h.session.picks).toHaveLength(6);
    runTo(h, () => phase(h) === 'draft');
    runTo(h, () => h.session.picks.length === 8);
    expect(h.session.getSnapshot().round).toBe(2);
  });

  it("plays the server's random pick for the local player, who cannot pick any more", () => {
    const onPick = vi.fn();
    const h = createOnlineSessionHandle({ ticket: ticketOf(7, firstSeat(7)), onPick });
    h.session.sync([2]);
    h.session.play(0);
    expect(h.session.picks).toEqual([]);
    runTo(h, () => h.session.picks.length === 1);
    expect(h.session.picks).toEqual([2]);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('is rebuilt when the server has picked something else', () => {
    const h = createOnlineSessionHandle({ ticket: ticketOf(8, firstSeat(8)) });
    h.session.play(0);
    h.session.sync([1, 2]);
    expect(h.session.picks).toEqual([1]);
    runTo(h, () => h.session.picks.length === 2);
    expect(hashState(h.match)).toBe(
      hashState(replayOnline(onlineConfigOf(ticketOf(8)), [1, 2]).state),
    );
  });

  it('is rebuilt out of a battle and even out of a finished match', () => {
    // The side that makes the sixth pick has the wrong last pick on its screen.
    const ticket = ticketOf(9);
    const picks = picksOf(ticket, 6);
    const last = createOnlineSessionHandle({ ticket, picks: picks.slice(0, 5) }).due as 0 | 1;
    const h = createOnlineSessionHandle({ ticket: ticketOf(9, last), picks: picks.slice(0, 5) });
    const right = picks[5] as number;
    h.session.play((right + 1) % 3);
    runTo(h, () => phase(h) === 'battle');
    h.session.advance(200);
    h.session.sync(picks);
    expect(phase(h)).toBe('intro');
    expect(h.session.battle.tick).toBe(0);
    runTo(h, () => phase(h) === 'draft');
    expect(hashState(h.match)).toBe(hashState(replayOnline(onlineConfigOf(ticket), picks).state));

    const whole = picksOf(ticket);
    const end = createOnlineSessionHandle({ ticket, picks: whole.slice(0, -1) }).due as 0 | 1;
    const f = createOnlineSessionHandle({ ticket: ticketOf(9, end), picks: whole.slice(0, -1) });
    f.session.play(((whole[whole.length - 1] as number) + 1) % 3);
    for (let i = 0; i < 2000 && phase(f) !== 'finished' && phase(f) !== 'draft'; i++) {
      f.session.advance(250);
    }
    f.session.sync(whole);
    expect(phase(f)).toBe('intro');
    runTo(f, () => phase(f) === 'finished');
    expect(f.session.picks).toEqual(whole);
  });

  it('ends at once with the given winner, in every phase, and stays ended', () => {
    const ticket = ticketOf(10);
    const picks = picksOf(ticket, 6);
    for (const wanted of ['draft', 'battle', 'roundEnd'] as const) {
      const h = createOnlineSessionHandle({ ticket });
      if (wanted !== 'draft') h.session.sync(picks);
      runTo(h, () => phase(h) === wanted);
      const { lives } = h.session.getSnapshot();
      h.session.end(1);
      const snap = h.session.getSnapshot();
      expect(snap).toMatchObject({ phase: 'finished', winner: 1, turn: null, offer: null, lives });
      h.session.sync(picks);
      h.session.advance(200);
      h.session.end(0);
      expect(h.session.getSnapshot().winner).toBe(1);
      expect(phase(h)).toBe('finished');
    }
  });

  it('resumes without display: in the draft, or inside the battle that is still shown', () => {
    const ticket = ticketOf(12);
    const picks = picksOf(ticket, 6);
    const { state, battleTicks } = replayOnline(onlineConfigOf(ticket), picks);
    const total = battleDisplayMs(battleTicks as number);

    const late = createOnlineSessionHandle({ ticket, picks, draftMs: -500 });
    expect(phase(late)).toBe('draft');
    expect(hashState(late.match)).toBe(hashState(state));

    const fresh = createOnlineSessionHandle({ ticket, picks, draftMs: total });
    expect(phase(fresh)).toBe('intro');

    const inside = createOnlineSessionHandle({ ticket, picks, draftMs: total - 3000 });
    expect(phase(inside)).toBe('battle');
    expect(inside.session.battle.tick).toBe(42); // (3000 - 900) / 50
    let shown = 0;
    runTo(
      inside,
      () => {
        shown += 50;
        return phase(inside) === 'draft';
      },
      50,
    );
    expect(Math.abs(shown - (total - 3000))).toBeLessThan(200);
    expect(hashState(inside.match)).toBe(hashState(state));

    const inDraft = createOnlineSessionHandle({ ticket, picks: picks.slice(0, 3) });
    expect(inDraft.session.picks).toHaveLength(3);
  });

  it('catches up only when it is far behind', () => {
    const ticket = ticketOf(13);
    const picks = picksOf(ticket, 7);
    const { battleTicks } = replayOnline(onlineConfigOf(ticket), picks.slice(0, 6));
    const total = battleDisplayMs(battleTicks as number);
    const h = createOnlineSessionHandle({ ticket });
    h.session.sync(picks.slice(0, 6));
    runTo(h, () => phase(h) === 'battle');
    const { battle } = h.session;
    h.catchUp(total - 1500);
    expect(h.session.battle).toBe(battle);
    // Back from the background: the draft has been open for a while.
    h.session.sync(picks);
    h.catchUp(-4000);
    expect(phase(h)).toBe('draft');
    expect(h.session.picks).toEqual(picks);
  });

  it('a whole missed round is left out, the last battle of a match is always shown', () => {
    const ticket = ticketOf(14);
    const whole = picksOf(ticket);
    const h = createOnlineSessionHandle({ ticket });
    h.session.sync(whole);
    h.catchUp(-100_000);
    expect(phase(h)).toBe('intro');
    expect(h.session.picks).toEqual(whole);
    h.catchUp(-100_000);
    expect(phase(h)).toBe('intro');
    runTo(h, () => phase(h) === 'finished');
    expect(h.session.getSnapshot().winner).toBe(h.match.winner);
  });
});
