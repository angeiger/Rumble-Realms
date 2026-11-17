import type { ApiResponse } from '@rumble-realms/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setBackendForTests } from '../backend/index.ts';
import type { FriendsData, PublicPlayer, SocialBackend } from '../backend/types.ts';
import { fakeBackend, fakePlayer } from '../ui/fakes.ts';
import { useAccountStore } from './accountStore.ts';
import { useFriendsStore } from './friendsStore.ts';

const pl = (id: string, username: string, elo = 1000): PublicPlayer => ({
  id,
  username,
  elo,
  highestArena: 1,
});

const FRIENDS: FriendsData = {
  friends: [pl('f1', 'Ben', 1200)],
  incoming: [pl('i1', 'Cleo')],
  outgoing: [pl('o1', 'Dora')],
};

function setup(reply: ApiResponse<unknown> = { ok: true, data: {} }, social?: SocialBackend) {
  const calls: unknown[] = [];
  const s: SocialBackend = social ?? {
    loadFriends: async () => structuredClone(FRIENDS),
    loadTop: async () => [pl('t1', 'Top', 1800)],
    countAbove: async () => 41,
  };
  setBackendForTests(
    fakeBackend({
      social: s,
      call: (async (action: string, request: unknown) => {
        calls.push([action, request]);
        return reply;
      }) as never,
    }),
  );
  return calls;
}

beforeEach(() => {
  useAccountStore.setState({ status: 'ready', player: fakePlayer({ elo: 1100 }) });
  useFriendsStore.getState().reset();
});
afterEach(() => setBackendForTests(null));

describe('friends store: loading', () => {
  it('loads friends, the top list and the count of players above me', async () => {
    setup();
    await useFriendsStore.getState().refresh();
    const s = useFriendsStore.getState();
    expect(s.status).toBe('ready');
    expect(s.data?.friends.map((p) => p.id)).toEqual(['f1']);
    expect(s.global).toEqual({ top: [pl('t1', 'Top', 1800)], countAbove: 41 });
  });

  it('skips the count when I am in the top list', async () => {
    const countAbove = vi.fn(async () => 0);
    setup(undefined, {
      loadFriends: async () => structuredClone(FRIENDS),
      loadTop: async () => [pl('u1', 'Anna', 1100)],
      countAbove,
    });
    await useFriendsStore.getState().refresh();
    expect(countAbove).not.toHaveBeenCalled();
    expect(useFriendsStore.getState().global?.countAbove).toBeNull();
  });

  it('reports a failed load as unavailable and keeps older data', async () => {
    setup();
    await useFriendsStore.getState().refresh();
    setup(undefined, {
      loadFriends: async () => {
        throw new Error('down');
      },
      loadTop: async () => [],
      countAbove: async () => 0,
    });
    await useFriendsStore.getState().refresh();
    const s = useFriendsStore.getState();
    expect(s.status).toBe('error');
    expect(s.loadError).toBe('unavailable');
    expect(s.data?.friends).toHaveLength(1);
  });

  it('does nothing in local mode (no social backend)', async () => {
    setBackendForTests(fakeBackend());
    await useFriendsStore.getState().refresh();
    expect(useFriendsStore.getState().status).toBe('idle');
  });
});

describe('friends store: own actions', () => {
  beforeEach(async () => {
    setup();
    await useFriendsStore.getState().refresh();
  });

  it('a pending request lands in the sent list', async () => {
    const calls = setup({ ok: true, data: { friend: pl('n1', 'Emil'), status: 'pending' } });
    const status = await useFriendsStore.getState().request('  Emil ');
    expect(status).toBe('pending');
    expect(calls).toEqual([['friend_request', { username: 'Emil' }]]);
    expect(useFriendsStore.getState().data?.outgoing.map((p) => p.username)).toEqual([
      'Dora',
      'Emil',
    ]);
  });

  it('an accepted request makes a friend and clears the incoming one', async () => {
    setup({ ok: true, data: { friend: pl('i1', 'Cleo'), status: 'accepted' } });
    expect(await useFriendsStore.getState().request('cleo')).toBe('accepted');
    const d = useFriendsStore.getState().data;
    expect(d?.friends.map((p) => p.username)).toEqual(['Ben', 'Cleo']);
    expect(d?.incoming).toEqual([]);
  });

  it.each([
    'player_not_found',
    'friend_self',
    'already_friends',
    'request_pending',
    'friend_limit',
    'username_missing',
  ] as const)('keeps the code %s as the action error', async (code) => {
    setup({ ok: false, error: { code } });
    expect(await useFriendsStore.getState().request('x')).toBeNull();
    expect(useFriendsStore.getState().actionError).toBe(code);
    expect(useFriendsStore.getState().busy).toBe(false);
  });

  it('reports a network failure as unavailable', async () => {
    setup({ ok: false, error: { code: 'internal', detail: 'unavailable' } });
    await useFriendsStore.getState().request('x');
    expect(useFriendsStore.getState().actionError).toBe('unavailable');
    setBackendForTests(
      fakeBackend({
        social: {
          loadFriends: async () => FRIENDS,
          loadTop: async () => [],
          countAbove: async () => 0,
        },
        call: async () => {
          throw new Error('offline');
        },
      }),
    );
    await useFriendsStore.getState().request('x');
    expect(useFriendsStore.getState().actionError).toBe('unavailable');
  });

  it('accepting moves the request to the friends, declining drops it', async () => {
    const calls = setup({ ok: true, data: { playerId: 'i1', status: 'accepted' } });
    await useFriendsStore.getState().respond('i1', true);
    expect(calls).toEqual([['friend_respond', { playerId: 'i1', accept: true }]]);
    expect(useFriendsStore.getState().data?.friends.map((p) => p.id)).toEqual(['f1', 'i1']);
    expect(useFriendsStore.getState().data?.incoming).toEqual([]);

    useFriendsStore.setState({ data: structuredClone(FRIENDS) });
    setup({ ok: true, data: { playerId: 'i1', status: 'declined' } });
    await useFriendsStore.getState().respond('i1', false);
    expect(useFriendsStore.getState().data?.friends.map((p) => p.id)).toEqual(['f1']);
    expect(useFriendsStore.getState().data?.incoming).toEqual([]);
  });

  it('removes a friend and withdraws a sent request', async () => {
    const calls = setup({ ok: true, data: { playerId: 'x' } });
    await useFriendsStore.getState().remove('f1');
    await useFriendsStore.getState().remove('o1');
    expect(calls).toEqual([
      ['friend_remove', { playerId: 'f1' }],
      ['friend_remove', { playerId: 'o1' }],
    ]);
    const d = useFriendsStore.getState().data;
    expect(d?.friends).toEqual([]);
    expect(d?.outgoing).toEqual([]);
    expect(d?.incoming).toHaveLength(1);
  });

  it('reloads when the row is already gone', async () => {
    const calls = setup({ ok: false, error: { code: 'player_not_found' } });
    const loads = vi.fn(async () => ({ friends: [], incoming: [], outgoing: [] }));
    setBackendForTests(
      fakeBackend({
        social: { loadFriends: loads, loadTop: async () => [], countAbove: async () => 0 },
        call: (async () => ({ ok: false, error: { code: 'player_not_found' } })) as never,
      }),
    );
    expect(calls).toEqual([]);
    await useFriendsStore.getState().respond('i1', true);
    await vi.waitFor(() => expect(loads).toHaveBeenCalled());
    expect(useFriendsStore.getState().actionError).toBe('player_not_found');
  });

  it('refuses a second action while one runs', async () => {
    let release: (v: ApiResponse<unknown>) => void = () => undefined;
    const calls: unknown[] = [];
    setBackendForTests(
      fakeBackend({
        social: {
          loadFriends: async () => FRIENDS,
          loadTop: async () => [],
          countAbove: async () => 0,
        },
        call: ((a: string) => {
          calls.push(a);
          return new Promise((r) => (release = r));
        }) as never,
      }),
    );
    const first = useFriendsStore.getState().remove('f1');
    expect(await useFriendsStore.getState().remove('o1')).toBe(false);
    release({ ok: true, data: { playerId: 'f1' } });
    await first;
    expect(calls).toHaveLength(1);
  });
});
