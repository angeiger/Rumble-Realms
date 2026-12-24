/**
 * How far each account has come with the tutorial (D-102), saved in this browser: nothing yet,
 * practice fight over (`fight`, the hints in the menu follow), or everything over (`done`).
 * A skipped part counts as done.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { PlayerState } from '../backend/types.ts';
import { t } from '../i18n/index.ts';
import type { OnlineState } from './onlineTypes.ts';
import { safeStorage } from './safeStorage.ts';
import { useGameStore } from './store.ts';
import { createTutorialSession } from './tutorialSession.ts';
import type { GameSession } from './types.ts';

export const TUTORIAL_STORAGE_KEY = 'rr.tutorial.v1';

export type TutorialStage = 'fight' | 'done';

export interface TutorialStore {
  /** By user id; missing = not begun. */
  stages: Record<string, TutorialStage>;
  /** The practice fight on the screen was started from the profile: no hints afterwards. */
  replay: boolean;
  /** Opens the practice fight, unless a battle is already on the screen. */
  start: (player: PlayerState, replay?: boolean) => void;
  /** The practice fight is over or skipped: back to the menu. */
  endFight: (userId: string) => void;
  /** The hints are over or skipped, or the player has gone into a real match by now. */
  finish: (userId: string) => void;
}

function stagesOf(value: unknown): Record<string, TutorialStage> {
  const saved = (value as { stages?: unknown } | null | undefined)?.stages;
  if (typeof saved !== 'object' || saved === null) return {};
  const valid = Object.entries(saved).filter(
    (entry): entry is [string, TutorialStage] => entry[1] === 'fight' || entry[1] === 'done',
  );
  return Object.fromEntries(valid);
}

export const useTutorialStore = create<TutorialStore>()(
  persist(
    (set, get) => {
      const setStage = (userId: string, stage: TutorialStage): void => {
        if (get().stages[userId] === stage) return;
        set((s) => ({ stages: { ...s.stages, [userId]: stage } }));
      };
      return {
        stages: {},
        replay: false,

        start(player, replay = false) {
          if (useGameStore.getState().screen === 'battle') return;
          let session: GameSession;
          try {
            session = createTutorialSession({
              playerName: player.username ?? '',
              opponentName: t('tutorial.opponent'),
            });
          } catch {
            // Never keep a new player out of the game because of the tutorial.
            setStage(player.userId, 'done');
            return;
          }
          set({ replay });
          useGameStore.getState().openTutorial(session);
        },

        endFight(userId) {
          const { replay } = get();
          // The stage first: the menu must not find the fight still to be played.
          setStage(userId, replay ? 'done' : 'fight');
          useGameStore.getState().backToMenu();
          if (replay) useGameStore.getState().setTab('profile');
          set({ replay: false });
        },

        finish: (userId) => setStage(userId, 'done'),
      };
    },
    {
      name: TUTORIAL_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ stages: state.stages }),
      merge: (persisted, current) => ({ ...current, stages: stagesOf(persisted) }),
    },
  ),
);

/**
 * Whether something online goes before the tutorial: an invitation link, a match that is being
 * opened or can be resumed, or a message about it that has not been closed yet.
 */
export function onlineBusy(
  online: Pick<OnlineState, 'available' | 'joinCode' | 'phase' | 'openMatch' | 'error'>,
): boolean {
  if (!online.available) return false;
  const { joinCode, phase, openMatch, error } = online;
  return joinCode !== null || phase !== 'idle' || openMatch !== null || error !== null;
}

/** Whether the practice fight comes before everything else in the menu. */
export function tutorialDue(
  player: PlayerState,
  stage: TutorialStage | undefined,
  /** `onlineBusy`: the tutorial waits. */
  inviteOpen: boolean,
): boolean {
  return (
    stage === undefined && player.gamesPlayed === 0 && player.pendingMatch === null && !inviteOpen
  );
}
