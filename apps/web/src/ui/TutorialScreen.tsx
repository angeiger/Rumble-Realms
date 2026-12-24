/** The practice fight (SPEC 9.4, D-102): the normal battle screen plus the mascot. */
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { useAccountStore } from '../game/accountStore.ts';
import { useGameStore } from '../game/store.ts';
import { coachDone, coachStep, LINE_MS, NEW_COACH, type LineId } from '../game/tutorialLines.ts';
import { useTutorialStore } from '../game/tutorialStore.ts';
import type { SessionSnapshot } from '../game/types.ts';
import { t } from '../i18n/index.ts';
import { BattleCanvas } from '../render/BattleCanvas.tsx';
import { BattleView, type BattleActions } from './BattleView.tsx';
import { Mascot } from './Mascot.tsx';

function lineText(line: LineId, snapshot: SessionSnapshot): string {
  const { me } = snapshot;
  return t(`tutorial.line.${line}`, {
    lives: snapshot.lives[me],
    name: snapshot.players[me === 0 ? 1 : 0].name,
  });
}

/** Mascot with a speech bubble; a tap closes it. The room around it lets taps through. */
export function CoachBubble({
  line,
  text,
  inDraft,
  onDone,
}: {
  line: LineId;
  text: string;
  /** Draft: right below the offer. Battle: at the bottom, where the units have left. */
  inDraft: boolean;
  onDone: () => void;
}): ReactElement {
  return (
    <div className="coach" data-place={inDraft ? 'draft' : 'battle'} data-line={line}>
      <Mascot size={64} />
      <button
        type="button"
        className="bubble"
        data-testid="coach"
        data-line={line}
        onClick={onDone}
      >
        <span role="status">{text}</span>
        {LINE_MS[line] !== null && (
          <span className="bubble__next" aria-hidden="true">
            ▸
          </span>
        )}
      </button>
    </div>
  );
}

/** Instead of the result: nothing was won or lost, it goes on with the pack or the menu. */
export function TutorialEnd({
  won,
  replay,
  onExit,
}: {
  won: boolean;
  replay: boolean;
  onExit: () => void;
}): ReactElement {
  return (
    <div className="modal modal--result" data-testid="tutorial-end" data-won={won}>
      <div className={`result result--${won ? 'win' : 'draw'} tutorial-end`}>
        <h2 className="result__title tutorial-end__title">
          {t(won ? 'tutorial.end.win' : 'tutorial.end.loss')}
        </h2>
        <Mascot size={150} />
        <p className="tutorial-end__text">
          {t(won ? 'tutorial.end.winText' : 'tutorial.end.lossText')}
        </p>
        <button
          type="button"
          className="btn tutorial-end__button"
          data-testid="tutorial-end-next"
          onClick={onExit}
        >
          {t(replay ? 'tutorial.end.menu' : 'tutorial.end.pack')}
        </button>
      </div>
    </div>
  );
}

export interface TutorialViewProps {
  snapshot: SessionSnapshot;
  field: ReactNode;
  actions: Pick<BattleActions, 'play' | 'setSpeed'>;
  /** Started from the profile. */
  replay: boolean;
  /** Skipped or finished. */
  onExit: () => void;
}

export function TutorialView({
  snapshot,
  field,
  actions,
  replay,
  onExit,
}: TutorialViewProps): ReactElement {
  const [coach, setCoach] = useState(NEW_COACH);
  const current = coachStep(coach, snapshot);
  if (current !== coach) setCoach(current);
  const line = current.queue[0] ?? null;

  useEffect(() => {
    const ms = line === null ? null : LINE_MS[line];
    if (line === null || ms === null) return;
    const id = window.setTimeout(() => setCoach((c) => coachDone(c, line)), ms);
    return () => window.clearTimeout(id);
  }, [line]);

  return (
    <div className="tutorial" data-testid="tutorial" data-line={line ?? ''}>
      <BattleView
        snapshot={snapshot}
        field={field}
        actions={{ ...actions, leave: onExit, playAgain: onExit }}
        tutorial={{
          exit: (
            <button
              type="button"
              className="icon-btn tutorial-skip"
              data-testid="tutorial-skip"
              aria-label={t('tutorial.skipLabel')}
              onClick={onExit}
            >
              {t('tutorial.skip')}
            </button>
          ),
          end: (
            <TutorialEnd won={snapshot.winner === snapshot.me} replay={replay} onExit={onExit} />
          ),
        }}
      />
      {line !== null && (
        <CoachBubble
          key={line}
          line={line}
          text={lineText(line, snapshot)}
          inDraft={snapshot.phase === 'draft' || snapshot.phase === 'roundEnd'}
          onDone={() => setCoach((c) => coachDone(c, line))}
        />
      )}
    </div>
  );
}

/** Container: the session lies in the game store like every other match, so the sound fits, too. */
export function TutorialScreen(): ReactElement | null {
  const session = useGameStore((s) => s.session);
  const snapshot = useGameStore((s) => s.snapshot);
  const play = useGameStore((s) => s.play);
  const setSpeed = useGameStore((s) => s.setSpeed);
  const replay = useTutorialStore((s) => s.replay);
  const endFight = useTutorialStore((s) => s.endFight);
  const userId = useAccountStore((s) => s.player?.userId ?? null);
  if (session === null || snapshot === null || userId === null) return null;
  return (
    <TutorialView
      snapshot={snapshot}
      field={<BattleCanvas session={session} />}
      actions={{ play, setSpeed }}
      replay={replay}
      onExit={() => endFight(userId)}
    />
  );
}
