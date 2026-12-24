import type { ReactElement } from 'react';
import { BattleCanvas } from '../render/BattleCanvas.tsx';
import { useOnlineStore } from '../game/onlineStore.ts';
import { usePackUi } from '../game/packUi.ts';
import { useGameStore } from '../game/store.ts';
import { BattleView } from './BattleView.tsx';

/** Container: reads the game store and hands the snapshot to the pure view. */
export function BattleScreen(): ReactElement | null {
  const session = useGameStore((s) => s.session);
  const snapshot = useGameStore((s) => s.snapshot);
  const play = useGameStore((s) => s.play);
  const setSpeed = useGameStore((s) => s.setSpeed);
  const report = useGameStore((s) => s.report);
  const arena = useGameStore((s) => s.arena);
  const backToMenu = useGameStore((s) => s.backToMenu);
  const startMatch = useGameStore((s) => s.startMatch);
  const retryReport = useGameStore((s) => s.retryReport);
  // Online match (D-099): same session and snapshot as a bot match, plus clock and notices.
  const phase = useOnlineStore((s) => s.phase);
  const kind = useOnlineStore((s) => s.kind);
  const clock = useOnlineStore((s) => s.clock);
  const connected = useOnlineStore((s) => s.connected);
  const missed = useOnlineStore((s) => s.missed);
  const ending = useOnlineStore((s) => s.ending);
  const giveUp = useOnlineStore((s) => s.giveUp);
  const search = useOnlineStore((s) => s.search);
  if (session === null || snapshot === null) return null;
  const online = phase === 'playing' && kind !== null;
  return (
    <BattleView
      snapshot={snapshot}
      report={report}
      actions={{
        play,
        setSpeed,
        leave: backToMenu,
        // "Play again": the finished match is booked, so a new one is never a resume.
        // Online it means a new opponent: back in the menu, the search window opens there.
        playAgain: online
          ? () => {
              backToMenu();
              void search();
            }
          : () => void startMatch(),
        retryReport: () => void retryReport(),
        openPack: (packId) => usePackUi.getState().show(packId),
        ...(online ? { giveUp: () => void giveUp() } : {}),
      }}
      field={<BattleCanvas session={session} arena={arena} />}
      {...(online ? { online: { kind, clock, connected, missed, ending } } : {})}
    />
  );
}
