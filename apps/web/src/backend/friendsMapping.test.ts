import type { FriendshipRow, PublicProfileRow } from '@rumble-realms/shared';
import { describe, expect, it } from 'vitest';
import { buildFriends, toPublicPlayer } from './friendsMapping.ts';

const prof = (id: string, username: string | null, elo = 1000): PublicProfileRow => ({
  id,
  username,
  elo,
  highest_arena: 2,
});
const row = (
  user_id: string,
  friend_id: string,
  status: FriendshipRow['status'],
): FriendshipRow => ({ user_id, friend_id, status, created_at: '2026-11-17T10:00:00Z' });

describe('toPublicPlayer', () => {
  it('maps the columns and skips players without a username', () => {
    expect(toPublicPlayer(prof('a', 'Anna', 1234))).toEqual({
      id: 'a',
      username: 'Anna',
      elo: 1234,
      highestArena: 2,
    });
    expect(toPublicPlayer(prof('b', null))).toBeNull();
  });
});

describe('buildFriends', () => {
  const profiles = [prof('a', 'Anna'), prof('b', 'Ben'), prof('c', 'Cleo'), prof('d', 'Dora')];

  it('sorts rows into friends, incoming and outgoing requests', () => {
    const rows = [
      row('me', 'a', 'accepted'),
      row('b', 'me', 'accepted'),
      row('c', 'me', 'pending'),
      row('me', 'd', 'pending'),
    ];
    const r = buildFriends('me', rows, profiles);
    expect(r.friends.map((p) => p.username)).toEqual(['Anna', 'Ben']);
    expect(r.incoming.map((p) => p.username)).toEqual(['Cleo']);
    expect(r.outgoing.map((p) => p.username)).toEqual(['Dora']);
  });

  it('skips rows without a usable profile and duplicates', () => {
    const rows = [
      row('me', 'a', 'accepted'),
      row('a', 'me', 'accepted'),
      row('me', 'ghost', 'pending'),
      row('me', 'nameless', 'accepted'),
    ];
    const r = buildFriends('me', rows, [...profiles, prof('nameless', null)]);
    expect(r.friends.map((p) => p.id)).toEqual(['a']);
    expect(r.incoming).toEqual([]);
    expect(r.outgoing).toEqual([]);
  });
});
