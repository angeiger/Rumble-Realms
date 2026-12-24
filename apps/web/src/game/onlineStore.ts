/** State of everything online: matchmaking, invitations and the turn clock (onlineTypes.ts). */
import { create } from 'zustand';
import type { OnlineState, OnlineStore } from './onlineTypes.ts';

export const IDLE_ONLINE: OnlineState = {
  available: false,
  phase: 'idle',
  searchSince: null,
  invite: null,
  challenges: [],
  openMatch: null,
  joinCode: null,
  error: null,
  kind: null,
  clock: null,
  connected: true,
  missed: { mine: 0, theirs: 0 },
};

const later = async (): Promise<void> => {};

export const useOnlineStore = create<OnlineStore>()((set) => ({
  ...IDLE_ONLINE,
  search: later,
  cancelSearch: later,
  challenge: later,
  createLink: later,
  cancelInvite: later,
  accept: later,
  decline: later,
  resume: later,
  giveUp: later,
  setJoinCode: (joinCode) => set({ joinCode }),
  clearError: () => set({ error: null }),
  watchLobby: () => () => {},
  reset: () => set(IDLE_ONLINE),
}));
