/** Pure mapping of `friendships` and `public_profiles` rows to the lists of the friends tab. */
import type { FriendshipRow, PublicProfileRow } from '@rumble-realms/shared';
import type { FriendsData, PublicPlayer } from './types.ts';

/** A public profile as a list entry; players without a username are left out (null). */
export function toPublicPlayer(row: PublicProfileRow): PublicPlayer | null {
  if (row.username === null || row.username === '') return null;
  return { id: row.id, username: row.username, elo: row.elo, highestArena: row.highest_arena };
}

const byName = (a: PublicPlayer, b: PublicPlayer): number =>
  a.username.localeCompare(b.username, undefined, { sensitivity: 'base' });

/**
 * Sorts the caller's friendship rows into friends, incoming and outgoing requests.
 * `user_id` of a row sent the request. Rows whose other player has no public profile
 * (or no username) are skipped; a player appears once even if two rows exist.
 */
export function buildFriends(
  meId: string,
  rows: readonly FriendshipRow[],
  profiles: readonly PublicProfileRow[],
): FriendsData {
  const byId = new Map<string, PublicPlayer>();
  for (const p of profiles) {
    const player = toPublicPlayer(p);
    if (player) byId.set(player.id, player);
  }
  const out: FriendsData = { friends: [], incoming: [], outgoing: [] };
  const seen = new Set<string>();
  for (const row of rows) {
    const sentByMe = row.user_id === meId;
    const otherId = sentByMe ? row.friend_id : row.user_id;
    if (otherId === meId || seen.has(otherId)) continue;
    const other = byId.get(otherId);
    if (!other) continue;
    seen.add(otherId);
    if (row.status === 'accepted') out.friends.push(other);
    else if (sentByMe) out.outgoing.push(other);
    else out.incoming.push(other);
  }
  out.friends.sort(byName);
  out.incoming.sort(byName);
  out.outgoing.sort(byName);
  return out;
}
