/**
 * The player's battle speed (SPEC 10 "Profil / Einstellungen"), saved in the browser. It is the
 * speed every new match starts with; the button in the battle changes it as well.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeStorage } from './safeStorage.ts';
import type { BattleSpeed } from './types.ts';

export const BATTLE_SPEED_STORAGE_KEY = 'rr.battleSpeed.v1';

/** All speeds the battle knows, in the order of the buttons. */
export const BATTLE_SPEEDS: readonly BattleSpeed[] = [1, 2];

export const DEFAULT_BATTLE_SPEED: BattleSpeed = 1;

/** A speed from storage or a button: anything unknown falls back to normal speed. */
export function parseBattleSpeed(value: unknown): BattleSpeed {
  return BATTLE_SPEEDS.find((s) => s === value) ?? DEFAULT_BATTLE_SPEED;
}

export interface BattleSpeedStore {
  speed: BattleSpeed;
  setSpeed: (speed: BattleSpeed) => void;
}

export const useBattleSpeed = create<BattleSpeedStore>()(
  persist(
    (set) => ({
      speed: DEFAULT_BATTLE_SPEED,
      setSpeed: (speed) => set({ speed: parseBattleSpeed(speed) }),
    }),
    {
      name: BATTLE_SPEED_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ speed: s.speed }),
      merge: (persisted, current) => ({
        ...current,
        speed: parseBattleSpeed((persisted as { speed?: unknown } | null)?.speed),
      }),
    },
  ),
);
