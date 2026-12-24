import { describe, expect, it } from 'vitest';
import { randomConfig, randomPicker, playMatch } from '../../engine/src/play.ts';
import { hashState, seedRng } from '../../engine/src/index.ts';
import { INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH } from './data/online.ts';
import {
  battleDisplayMs,
  newInviteCode,
  normalizeInviteCode,
  onlineResultOf,
  playOnlinePick,
  replayOnline,
  slotsOnOffer,
} from './online.ts';

describe('replayOnline', () => {
  it('reaches the same final state as the engine, pick by pick and at once', () => {
    for (let i = 0; i < 5; i++) {
      const rng = seedRng(1000 + i, 1);
      const cfg = randomConfig(rng);
      const played = playMatch(cfg, randomPicker(rng));

      const once = replayOnline(cfg, played.picks);
      expect(once.state.phase).toBe('finished');
      expect(hashState(once.state)).toBe(hashState(played));
      expect(slotsOnOffer(once.state)).toBe(0);

      const step = replayOnline(cfg, []);
      expect(step.battleTicks).toBeNull();
      let battles = 0;
      for (const slot of played.picks) {
        expect(slot).toBeLessThan(slotsOnOffer(step.state));
        const ticks = playOnlinePick(step.state, slot);
        if (ticks !== null) {
          battles++;
          expect(ticks).toBeGreaterThan(0);
        }
      }
      expect(battles).toBe(played.rounds.length);
      expect(hashState(step.state)).toBe(hashState(played));
    }
  });

  it('says how long the battle after the last pick was, and null inside a draft', () => {
    const rng = seedRng(7, 1);
    const cfg = randomConfig(rng);
    // Round 1 has three picks per player.
    expect(replayOnline(cfg, [0, 0, 0, 0, 0]).battleTicks).toBeNull();
    const round = replayOnline(cfg, [0, 0, 0, 0, 0, 0]);
    expect(round.battleTicks).toBeGreaterThan(0);
    expect(round.state.phase).toBe('draft');
    expect(round.state.round).toBe(2);
    expect(replayOnline(cfg, [0, 0, 0, 0, 0, 0, 0]).battleTicks).toBeNull();
  });

  it('throws on a slot that is not on offer and on picks after the end', () => {
    const rng = seedRng(8, 1);
    const cfg = randomConfig(rng);
    expect(() => replayOnline(cfg, [3])).toThrow();
    const played = playMatch(cfg, randomPicker(rng));
    expect(() => replayOnline(cfg, [...played.picks, 0])).toThrow();
  });
});

describe('results and times', () => {
  it('maps the winner to the stored result', () => {
    expect(onlineResultOf(0)).toBe('a_won');
    expect(onlineResultOf(1)).toBe('b_won');
    expect(onlineResultOf('draw')).toBe('draw');
  });

  it('adds intro and result pause to the battle', () => {
    expect(battleDisplayMs(0)).toBe(3400);
    expect(battleDisplayMs(200)).toBe(13_400);
  });
});

describe('invite codes', () => {
  it('creates codes that survive normalizing', () => {
    let n = 0;
    const randInt = (max: number): number => (n = (n * 31 + 7) % 1009) % max;
    for (let i = 0; i < 20; i++) {
      const code = newInviteCode(randInt);
      expect(code).toHaveLength(INVITE_CODE_LENGTH);
      expect([...code].every((c) => INVITE_CODE_ALPHABET.includes(c))).toBe(true);
      expect(normalizeInviteCode(code)).toBe(code);
    }
  });

  it('accepts typed codes with spaces, dashes and lower case', () => {
    expect(normalizeInviteCode(' abcd-2345 ')).toBe('ABCD2345');
  });

  it('rejects wrong lengths and characters', () => {
    for (const bad of ['', 'ABCD234', 'ABCD23456', 'ABCD234O', 'ABCD234!', 'ABCD/345']) {
      expect(normalizeInviteCode(bad)).toBeNull();
    }
  });
});
