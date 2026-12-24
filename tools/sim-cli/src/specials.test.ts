import { describe, expect, it } from 'vitest';
import { applyPick, createMatch, getOffer, seedRng } from '@rumble-realms/engine';
import type { CardId, MatchState } from '@rumble-realms/engine';
import { fullPlayer } from './deckStats.ts';
import { SPECIAL_KINDS, advantage, forceSpecial, runSpecialValue, tallyText } from './specials.ts';

const DECK: CardId[] = ['archer', 'knight', 'skeleton', 'healer'];

function match(): MatchState {
  return createMatch({ seed: 5, players: [fullPlayer(DECK, 1), fullPlayer(DECK, 1)] });
}

describe('forceSpecial', () => {
  it('puts the special card into the slot and normal cards into the others', () => {
    for (const kind of SPECIAL_KINDS) {
      const state = match();
      const cards = getOffer(state).slots.map((slot) => slot.card);
      expect(forceSpecial(state, 1, kind, seedRng(1, 0))).toBe(true);
      const { slots } = getOffer(state);
      expect(slots.map((slot) => slot.card)).toEqual(cards);
      expect(slots.map((slot) => slot.kind)).toEqual(['spawn', kind, 'spawn']);
      applyPick(state, 1);
      expect(state.lastPick?.kind).toBe(kind);
    }
  });

  it('refuses an upgrade if every upgrade of the card is active', () => {
    const state = match();
    const { player, slots } = getOffer(state);
    state.activeUpgrades[player][slots[0]!.card] = 7;
    expect(forceSpecial(state, 0, 'upgrade', seedRng(1, 0))).toBe(false);
  });
});

describe('runSpecialValue', () => {
  it('is reproducible and counts every sample once per grouping', () => {
    const r = runSpecialValue('elite', 4, 3, 1);
    expect(runSpecialValue('elite', 4, 3, 1)).toEqual(r);
    expect(r.all.samples).toBe(4);
    expect(r.byRound.reduce((n, t) => n + t.samples, 0)).toBe(4);
    expect([...r.byCount.values()].reduce((n, t) => n + t.samples, 0)).toBe(4);
    expect(r.whenChosen.samples).toBe(r.all.chosen);
    expect(r.all.take).toBeLessThanOrEqual(4);
  }, 60_000);
});

describe('advantage', () => {
  it('is the mean difference with a paired interval', () => {
    // Differences +1, +1, 0, 0: mean 0.5, standard deviation 0.5.
    const t = { samples: 4, take: 3, skip: 1, diffSq: 2, chosen: 2 };
    expect(advantage(t).mean).toBe(0.5);
    expect(advantage(t).ci).toBeCloseTo(1.96 * 0.25);
    expect(tallyText('x', t, 'medium')).toContain('taken 75.0 %, not taken 25.0 %');
    expect(tallyText('x', { ...t, samples: 0 }, 'medium')).toBe('x: no samples');
  });
});
