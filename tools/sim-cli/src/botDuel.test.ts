import { describe, expect, it } from 'vitest';
import { BOT_PROFILES } from '@rumble-realms/engine';
import type { BotLevelId } from '@rumble-realms/engine';
import {
  BOT_SECTION_END,
  BOT_SECTION_START,
  botDuelMarkdown,
  botSection,
  duelSetup,
  firstShare,
  maxByRound,
  profilesOf,
  quantile,
  runBotDuel,
  withBotSection,
} from './botDuel.ts';
import type { BotDuelResult } from './botDuel.ts';

describe('duelSetup', () => {
  it('plays every pairing of profiles, then the same with the sides swapped', () => {
    const a = profilesOf('medium');
    const b = profilesOf('easy');
    const pairs = a.length * b.length;
    const seen = new Set<string>();
    for (let i = 0; i < 2 * pairs; i++) {
      const s = duelSetup('medium', 'easy', i);
      expect(s.first.level).toBe('medium');
      expect(s.second.level).toBe('easy');
      expect(s.firstSide).toBe(i < pairs ? 0 : 1);
      seen.add(`${s.first.id}/${s.second.id}/${s.firstSide}`);
    }
    expect(seen.size).toBe(2 * pairs);
    expect(duelSetup('medium', 'easy', 2 * pairs)).toEqual(duelSetup('medium', 'easy', 0));
  });

  it('rejects a level without profiles', () => {
    expect(() => duelSetup('legend' as BotLevelId, 'easy', 0)).toThrow();
  });

  it('knows the profiles of every level', () => {
    for (const p of BOT_PROFILES) expect(profilesOf(p.level)).toContain(p);
  });
});

describe('statistics', () => {
  it('quantile uses the nearest rank and handles an empty list', () => {
    expect(quantile([], 0.5)).toBe(0);
    expect(quantile([5, 1, 4, 2, 3], 0.5)).toBe(3);
    expect(quantile([5, 1, 4, 2, 3], 0.95)).toBe(5);
    expect(quantile([5, 1, 4, 2, 3], 1)).toBe(5);
    expect(quantile([5, 1, 4, 2, 3], 0)).toBe(1);
  });

  it('maxByRound takes the largest time per round, 0 for rounds without a decision', () => {
    expect(maxByRound({ ms: [3, 7, 2, 9], rounds: [1, 1, 3, 3] })).toEqual([7, 0, 9]);
    expect(maxByRound({ ms: [], rounds: [] })).toEqual([]);
  });

  it('firstShare counts a draw as half a win', () => {
    const r = { matches: 4, wins: 2, draws: 1, losses: 1 } as BotDuelResult;
    expect(firstShare(r)).toBe(0.625);
    expect(firstShare({ ...r, matches: 0, wins: 0, draws: 0, losses: 0 })).toBe(0);
  });
});

describe('runBotDuel', () => {
  // Cheap levels only: easy and medium do not simulate.
  const options = { first: 'medium', second: 'easy', matches: 4, seed: 3 } as const;

  it('plays whole matches and records results, times and replays', () => {
    let tick = 0;
    const progress: number[] = [];
    const r = runBotDuel({ ...options, now: () => tick++, onMatch: (i) => progress.push(i) });
    expect(progress).toEqual([0, 1, 2, 3]);
    expect(r.matches).toBe(4);
    expect(r.wins + r.draws + r.losses).toBe(4);
    expect(r.replayMs).toHaveLength(4);
    expect(r.rounds).toHaveLength(4);
    let profileMatches = 0;
    for (const p of r.byProfile.values()) profileMatches += p.matches;
    expect(profileMatches).toBe(4);
    for (const t of [r.times.first, r.times.second]) {
      expect(t.ms.length).toBeGreaterThan(0);
      expect(t.rounds).toHaveLength(t.ms.length);
      // The fake clock advances by one per call: every decision takes 1 "ms".
      expect(new Set(t.ms)).toEqual(new Set([1]));
    }
  });

  it('gives the same results for the same seed', () => {
    const a = runBotDuel(options);
    const b = runBotDuel(options);
    expect([a.wins, a.draws, a.losses, a.rounds]).toEqual([b.wins, b.draws, b.losses, b.rounds]);
    expect(a.times.first.rounds).toEqual(b.times.first.rounds);
  });
});

describe('bot section in docs/BALANCE.md', () => {
  const r = runBotDuel({ first: 'medium', second: 'easy', matches: 2, seed: 5 });
  const section = botDuelMarkdown(r, 5, 9);

  it('writes a marked German section with the result and the times', () => {
    expect(section.startsWith(`${BOT_SECTION_START}\n`)).toBe(true);
    expect(section.endsWith(`${BOT_SECTION_END}\n`)).toBe(true);
    expect(section).toContain('## Bot gegen Bot: medium gegen easy');
    expect(section).toContain('--matches 2 --seed 5');
    expect(section).toContain('ENGINE_VERSION 9');
    expect(section).toContain('**Siegquote medium:**');
    const names = new Set(profilesOf('medium').map((p) => p.name));
    expect([...names].some((name) => section.includes(name))).toBe(true);
  });

  it('finds, replaces and appends the section', () => {
    expect(botSection('# Report\n')).toBeNull();
    const appended = withBotSection('# Report\n', section);
    expect(appended).toBe(`# Report\n\n${section}`);
    expect(botSection(appended)).toBe(section);
    expect(withBotSection('', section)).toBe(section);
    expect(withBotSection('# Report', section)).toBe(`# Report\n\n${section}`);

    const other = section.replace('medium gegen easy', 'x gegen y');
    const replaced = withBotSection(`${appended}\n## After\n`, other);
    expect(replaced).toBe(`# Report\n\n${other}\n## After\n`);
    expect(botSection(replaced)).toBe(other);
  });
});
