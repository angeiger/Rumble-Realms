/**
 * Friends tab state (SPEC 10, D-094): friend list, requests and leaderboards. Reads go through
 * `backend.social`, writes only through the API actions; after an own action the lists are
 * updated locally (no reload). Not persisted.
 */
import {
  LEADERBOARD_SIZE,
  type ApiAction,
  type ApiRequestOf,
  type ApiResponseOf,
  type FriendshipStatus,
} from '@rumble-realms/shared';
import { create } from 'zustand';
import { getBackend } from '../backend/index.ts';
import type { FriendsData, PublicPlayer } from '../backend/types.ts';
import { uiErrorOf, type UiErrorCode } from '../ui/accountText.ts';
import { useAccountStore } from './accountStore.ts';

export type BoardKind = 'friends' | 'global';
export type FriendsStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface GlobalData {
  top: PublicPlayer[];
  /** Players with more Elo than I have (only fetched if I am not in the top list), else null. */
  countAbove: number | null;
}

export interface FriendsStore {
  status: FriendsStatus;
  /** Player the data belongs to; other data is dropped on sign-in as someone else. */
  userId: string | null;
  data: FriendsData | null;
  global: GlobalData | null;
  board: BoardKind;
  /** Failure of the last load. */
  loadError: UiErrorCode | null;
  /** Failure of the last own action (add, answer, remove); cleared when the next one starts. */
  actionError: UiErrorCode | null;
  /** An own action is running. */
  busy: boolean;

  setBoard: (board: BoardKind) => void;
  /** (Re)loads friends and leaderboards for the signed-in player. */
  refresh: () => Promise<void>;
  /** Resolves to the new state of the friendship, or null if the request failed. */
  request: (username: string) => Promise<FriendshipStatus | null>;
  respond: (playerId: string, accept: boolean) => Promise<boolean>;
  /** Removes a friend or withdraws a sent request. */
  remove: (playerId: string) => Promise<boolean>;
  clearActionError: () => void;
  reset: () => void;
}

const INITIAL = {
  status: 'idle' as FriendsStatus,
  userId: null,
  data: null,
  global: null,
  board: 'friends' as BoardKind,
  loadError: null,
  actionError: null,
  busy: false,
};

let loadToken = 0;

const byName = (list: PublicPlayer[]): PublicPlayer[] =>
  [...list].sort((a, b) =>
    a.username.localeCompare(b.username, undefined, { sensitivity: 'base' }),
  );

const without = (list: PublicPlayer[], id: string): PublicPlayer[] =>
  list.filter((p) => p.id !== id);

export const useFriendsStore = create<FriendsStore>()((set, get) => {
  /** Runs one API action; failures become `actionError` ('unavailable' for network trouble). */
  async function act<A extends ApiAction>(
    action: A,
    request: ApiRequestOf<A>,
    onOk: (data: ApiResponseOf<A>) => void,
  ): Promise<boolean> {
    if (get().busy) return false;
    set({ busy: true, actionError: null });
    try {
      const res = await getBackend().call(action, request);
      if (res.ok) {
        onOk(res.data);
        set({ busy: false });
        return true;
      }
      const error = uiErrorOf(res);
      set({ busy: false, actionError: error });
      // The row is gone already (other side withdrew, or removed meanwhile): show the real state.
      if (error === 'player_not_found' && action !== 'friend_request') void get().refresh();
      return false;
    } catch {
      set({ busy: false, actionError: 'unavailable' });
      return false;
    }
  }

  const update = (fn: (d: FriendsData) => FriendsData): void => {
    const d = get().data;
    if (d) set({ data: fn(d) });
  };

  return {
    ...INITIAL,

    setBoard: (board) => set({ board }),
    clearActionError: () => set({ actionError: null }),
    reset: () => {
      loadToken++;
      set({ ...INITIAL });
    },

    async refresh() {
      const social = getBackend().social;
      const me = useAccountStore.getState().player;
      if (!social || !me) return;
      const token = ++loadToken;
      const sameUser = get().userId === me.userId;
      set({
        status: 'loading',
        loadError: null,
        userId: me.userId,
        ...(sameUser ? {} : { data: null, global: null, actionError: null }),
      });
      try {
        const [data, top] = await Promise.all([
          social.loadFriends(),
          social.loadTop(LEADERBOARD_SIZE),
        ]);
        const inTop = top.some((p) => p.id === me.userId);
        const countAbove = inTop ? null : await social.countAbove(me.elo);
        if (token !== loadToken) return;
        set({ status: 'ready', data, global: { top, countAbove }, loadError: null });
      } catch {
        if (token !== loadToken) return;
        // Keep older data on screen; the error is shown above it.
        set({ status: 'error', loadError: 'unavailable' });
      }
    },

    async request(username) {
      let result: FriendshipStatus | null = null;
      await act('friend_request', { username: username.trim() }, ({ friend, status }) => {
        result = status;
        update((d) => ({
          friends:
            status === 'accepted' ? byName([...without(d.friends, friend.id), friend]) : d.friends,
          incoming: without(d.incoming, friend.id),
          outgoing:
            status === 'pending' ? byName([...without(d.outgoing, friend.id), friend]) : d.outgoing,
        }));
      });
      return result;
    },

    respond: (playerId, accept) =>
      act('friend_respond', { playerId, accept }, (data) => {
        update((d) => {
          const who = d.incoming.find((p) => p.id === playerId);
          return {
            friends:
              data.status === 'accepted' && who
                ? byName([...without(d.friends, playerId), who])
                : d.friends,
            incoming: without(d.incoming, playerId),
            outgoing: d.outgoing,
          };
        });
      }),

    remove: (playerId) =>
      act('friend_remove', { playerId }, () => {
        update((d) => ({
          friends: without(d.friends, playerId),
          incoming: d.incoming,
          outgoing: without(d.outgoing, playerId),
        }));
      }),
  };
});
