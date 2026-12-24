/** Whether the reward pack dialog is open, and which pack to show first. Not persisted. */
import { create } from 'zustand';

export interface PackUiStore {
  open: boolean;
  /** Pack to show first (e.g. the one of the match just won); null = the oldest. */
  preferId: string | null;
  /** The welcome pack that has already opened by itself since the start of the app (SPEC 9.5). */
  welcomeShown: string | null;
  show: (preferId?: string | null) => void;
  /** Opens the welcome pack by itself, once per start of the app. */
  showWelcome: (packId: string) => void;
  close: () => void;
}

export const usePackUi = create<PackUiStore>()((set) => ({
  open: false,
  preferId: null,
  welcomeShown: null,
  show: (preferId = null) => set({ open: true, preferId }),
  showWelcome: (packId) => set({ open: true, preferId: packId, welcomeShown: packId }),
  close: () => set({ open: false, preferId: null }),
}));
