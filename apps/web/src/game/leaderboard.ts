/** Pure ranking for the leaderboards (SPEC 10, D-094): equal Elo shares one place. */
import type { PublicPlayer } from '../backend/types.ts';

export interface RankedEntry {
  player: PublicPlayer;
  /** 1 + number of players with a higher Elo (so 1, 2, 2, 4 ...). */
  rank: number;
  isMe: boolean;
}

/** Place of a player with `elo` when `above` players have more Elo. */
export function rankFromCount(above: number): number {
  return 1 + above;
}

/** Sorts by Elo (high first), then by name, and assigns the places. */
export function rankPlayers(players: readonly PublicPlayer[], meId: string): RankedEntry[] {
  const sorted = [...players].sort(
    (a, b) =>
      b.elo - a.elo ||
      a.username.localeCompare(b.username, undefined, { sensitivity: 'base' }) ||
      (a.id < b.id ? -1 : 1),
  );
  const out: RankedEntry[] = [];
  let rank = 1;
  sorted.forEach((player, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && prev.elo !== player.elo) rank = i + 1;
    out.push({ player, rank, isMe: player.id === meId });
  });
  return out;
}

/** The friends board: me and my friends. */
export function friendsBoard(me: PublicPlayer, friends: readonly PublicPlayer[]): RankedEntry[] {
  return rankPlayers([me, ...friends.filter((f) => f.id !== me.id)], me.id);
}

export interface GlobalBoard {
  /** The top list, ranked. */
  entries: RankedEntry[];
  /** My place when I am not in the top list, else null (my row is marked in `entries`). */
  outsideRank: number | null;
}

/** The global board from the top list and the count of players above me. */
export function globalBoard(
  top: readonly PublicPlayer[],
  meId: string,
  countAboveMe: number | null,
): GlobalBoard {
  const entries = rankPlayers(top, meId);
  const inTop = entries.some((e) => e.isMe);
  return {
    entries,
    outsideRank: inTop || countAboveMe === null ? null : rankFromCount(countAboveMe),
  };
}
