import { describe, expect, it } from 'vitest';
import type { PublicPlayer } from '../backend/types.ts';
import { friendsBoard, globalBoard, rankFromCount, rankPlayers } from './leaderboard.ts';

const p = (id: string, elo: number, username = id): PublicPlayer => ({
  id,
  username,
  elo,
  highestArena: 1,
});

describe('rankPlayers', () => {
  it('sorts by Elo and gives equal Elo the same place', () => {
    const ranked = rankPlayers([p('a', 1000), p('b', 1200), p('c', 1000), p('d', 900)], 'a');
    expect(ranked.map((e) => [e.player.id, e.rank])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2],
      ['d', 4],
    ]);
    expect(ranked.filter((e) => e.isMe).map((e) => e.player.id)).toEqual(['a']);
  });

  it('breaks ties by name for display only', () => {
    const ranked = rankPlayers([p('2', 1000, 'zoe'), p('1', 1000, 'Anna')], 'x');
    expect(ranked.map((e) => e.player.username)).toEqual(['Anna', 'zoe']);
    expect(ranked.map((e) => e.rank)).toEqual([1, 1]);
  });

  it('is empty for no players', () => {
    expect(rankPlayers([], 'a')).toEqual([]);
  });
});

describe('friendsBoard', () => {
  it('ranks me together with my friends', () => {
    const board = friendsBoard(p('me', 1100), [p('f1', 1300), p('f2', 800)]);
    expect(board.map((e) => [e.player.id, e.rank, e.isMe])).toEqual([
      ['f1', 1, false],
      ['me', 2, true],
      ['f2', 3, false],
    ]);
  });

  it('shows only me without friends and never lists me twice', () => {
    expect(friendsBoard(p('me', 1000), []).map((e) => e.rank)).toEqual([1]);
    expect(friendsBoard(p('me', 1000), [p('me', 1000)])).toHaveLength(1);
  });
});

describe('globalBoard', () => {
  const top = [p('a', 1500), p('b', 1400), p('c', 1400)];

  it('marks my row when I am in the top list and shows no extra place', () => {
    const g = globalBoard(top, 'c', null);
    expect(g.outsideRank).toBeNull();
    expect(g.entries.find((e) => e.isMe)?.rank).toBe(2);
  });

  it('shows 1 + players above me when I am not in the list', () => {
    const g = globalBoard(top, 'me', 250);
    expect(g.outsideRank).toBe(251);
    expect(g.entries.some((e) => e.isMe)).toBe(false);
  });

  it('shows no place while the count is unknown', () => {
    expect(globalBoard(top, 'me', null).outsideRank).toBeNull();
  });

  it('rankFromCount is one more than the players above', () => {
    expect(rankFromCount(0)).toBe(1);
    expect(rankFromCount(99)).toBe(100);
  });
});
