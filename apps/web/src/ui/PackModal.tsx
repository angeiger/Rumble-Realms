import type { CardId } from '@rumble-realms/engine';
import type { PackReward } from '@rumble-realms/shared';
import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { playSfx } from '../audio/instance.ts';
import type { PackInfo } from '../backend/types.ts';
import { t } from '../i18n/index.ts';
import type { UiErrorCode } from './accountText.ts';
import { cardName } from './CardView.tsx';
import { collectionErrorText } from './collection.ts';
import { FigureImage } from './FigureImage.tsx';
import { CoinIcon, JokerIcon } from './icons.tsx';
import { PackChest } from './PackChest.tsx';
import {
  burstParticles,
  countUpValue,
  nextPack,
  packTitle,
  pickPack,
  rewardAmount,
  rewardLine,
  rewardTone,
  withAmount,
} from './packLogic.ts';
import {
  BURST_MS,
  LAND_MS,
  createPackSequence,
  type PackPhase,
  type PackSequence,
} from './packSequence.ts';

export interface OpenedPack {
  reward: PackReward;
  cardUnlocked: boolean;
}

export type OpenOutcome = ({ ok: true } & OpenedPack) | { ok: false; error: UiErrorCode };

export interface PackModalProps {
  /** Unopened packs (oldest first). */
  packs: readonly PackInfo[];
  /** Pack to show first, if still unopened. */
  preferId: string | null;
  busy: boolean;
  onOpen: (packId: string) => Promise<OpenOutcome>;
  onClose: () => void;
  /** Only for tests: start with this reward already shown. */
  initialOpened?: OpenedPack;
}

interface Shown {
  id: string;
  kind: PackInfo['kind'];
  opened: OpenedPack | null;
}

const COUNT_MS = BURST_MS - LAND_MS;

/** Counts the amount up from 1 while the reward bursts out; otherwise (also when skipped) the final value. */
function useCountUp(target: number, counting: boolean): number {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!counting) return;
    let frame = 0;
    const t0 = performance.now() + LAND_MS;
    const tick = (now: number): void => {
      setProgress(Math.min(1, Math.max(0, (now - t0) / COUNT_MS)));
      if (now - t0 < COUNT_MS) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [counting]);
  return counting ? countUpValue(target, progress) : target;
}

function RewardInfo({ opened, counting }: { opened: OpenedPack; counting: boolean }): ReactElement {
  const { reward } = opened;
  const n = useCountUp(rewardAmount(reward), counting);
  const line = rewardLine(withAmount(reward, n), opened.cardUnlocked);
  return (
    <div className="pack-info">
      {reward.kind === 'cards' && (
        <div className="pack-reward__name" data-testid="pack-reward-name">
          {cardName(reward.card)}
        </div>
      )}
      <div className="pack-reward__text" data-testid="pack-reward-text">
        {line.text}
      </div>
      {line.isNew && (
        <div className="pack-reward__new" data-testid="pack-reward-new">
          {t('pack.newCard')}
        </div>
      )}
    </div>
  );
}

function RewardArt({ reward }: { reward: PackReward }): ReactElement {
  return (
    <div className="pack-fly">
      <div className="pack-fly__y">
        {reward.kind === 'cards' && (
          <div className="pack-reward__art" data-card={reward.card}>
            <FigureImage card={reward.card as CardId} />
          </div>
        )}
        {reward.kind === 'gold' && (
          <div className="pack-reward__art pack-reward__art--icon">
            <CoinIcon size={72} />
          </div>
        )}
        {reward.kind === 'jokers' && (
          <div className="pack-reward__art pack-reward__art--icon">
            <JokerIcon size={72} />
          </div>
        )}
      </div>
    </div>
  );
}

function Particles({ count }: { count: number }): ReactElement {
  return (
    <div className="pack-sparks" aria-hidden="true">
      {burstParticles(count).map((p, i) => (
        <span
          key={i}
          className={`pack-spark pack-spark--${i % 3}`}
          style={
            {
              '--dx': `${p.dx}px`,
              '--dy': `${p.dy}px`,
              '--rot': `${p.rot}deg`,
              '--delay': `${p.delay}ms`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Owns the sequence controller (timers are cleared when the dialog closes). */
function usePackSequence(initial: PackPhase): { phase: PackPhase; seq: PackSequence | null } {
  const [phase, setPhase] = useState<PackPhase>(initial);
  const [seq, setSeq] = useState<PackSequence | null>(null);
  const first = useRef(initial);
  useEffect(() => {
    const s = createPackSequence({
      initialPhase: first.current === 'reward' ? 'reward' : 'closed',
      reducedMotion: prefersReducedMotion(),
      onPhase: setPhase,
      onCue: (cue) => playSfx(cue),
    });
    setSeq(s);
    return () => {
      s.dispose();
      setSeq(null);
    };
  }, []);
  return { phase, seq };
}

/** Dialog that opens the unopened packs one after the other, with the comic animation (SPEC 7.4). */
export function PackModal({
  packs,
  preferId,
  busy,
  onOpen,
  onClose,
  initialOpened,
}: PackModalProps): ReactElement | null {
  const [shown, setShown] = useState<Shown | null>(() => {
    const first = pickPack(packs, preferId);
    return first === null
      ? null
      : { id: first.id, kind: first.kind, opened: initialOpened ?? null };
  });
  const [error, setError] = useState<UiErrorCode | null>(null);
  const [skipped, setSkipped] = useState(false);
  const { phase, seq } = usePackSequence(initialOpened !== undefined ? 'reward' : 'closed');
  if (shown === null) return null;

  const more = packs.filter((p) => p.id !== shown.id).length;
  const opened = shown.opened;
  const flying = phase === 'bursting' || phase === 'reward';
  const tone = opened !== null ? rewardTone(opened.reward) : null;
  const fresh = opened !== null && opened.cardUnlocked;

  const open = async (): Promise<void> => {
    if (seq === null || phase !== 'closed' || busy) return;
    setError(null);
    setSkipped(false);
    seq.start();
    const res = await onOpen(shown.id);
    if (res.ok) {
      // Keep the reward until the animation shows it; the sequence decides when.
      setShown({ ...shown, opened: { reward: res.reward, cardUnlocked: res.cardUnlocked } });
      seq.resolve();
    } else {
      setError(res.error);
      seq.fail();
    }
  };

  const next = (): void => {
    const following = nextPack(packs, shown.id);
    if (following === null) {
      onClose();
      return;
    }
    seq?.reset();
    setSkipped(false);
    setShown({ id: following.id, kind: following.kind, opened: null });
    setError(null);
  };

  const skip = (): void => {
    if (phase !== 'shaking' && phase !== 'bursting') return;
    setSkipped(true);
    seq?.skip();
  };

  const dataPhase = phase === 'closed' ? 'closed' : phase === 'reward' ? 'opened' : 'opening';
  const showReward = flying && opened !== null;

  return (
    <div
      className="modal modal--pack"
      data-testid="pack-modal"
      data-phase={dataPhase}
      data-kind={shown.kind}
    >
      <div
        className="dialog pack-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={packTitle(shown.kind)}
        onClick={skip}
      >
        <h2 className="dialog__title" data-testid="pack-title">
          {packTitle(shown.kind)}
        </h2>
        <div
          key={shown.id}
          className={`pack-show pack-show--${phase}${fresh ? ' pack-show--new' : ''}${
            skipped ? ' pack-show--skipped' : ''
          }`}
          data-testid={showReward && phase === 'reward' ? 'pack-reward' : undefined}
          data-kind={showReward ? opened.reward.kind : undefined}
          data-tone={tone ?? undefined}
        >
          <div className="pack-stage" onClick={phase === 'closed' ? () => void open() : undefined}>
            <div className="pack-rays" aria-hidden="true" />
            <div className="pack-chest-wrap">
              <PackChest open={flying} size={160} />
            </div>
            {flying && <Particles count={fresh ? 16 : 10} />}
            {showReward && <RewardArt reward={opened.reward} />}
          </div>
          <div className="pack-info-slot">
            {showReward && <RewardInfo opened={opened} counting={phase === 'bursting'} />}
          </div>
        </div>
        {phase === 'reward' ? (
          <button
            type="button"
            className="btn btn--big pack-dialog__btn"
            data-testid="pack-next"
            onClick={next}
          >
            {t('pack.next')}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn--big pack-dialog__btn"
            data-testid="pack-open"
            disabled={phase !== 'closed' || busy}
            onClick={() => void open()}
          >
            {phase !== 'closed' ? t('pack.opening') : t('pack.open')}
          </button>
        )}
        {error !== null && (
          <p className="pack-dialog__error" role="alert" data-testid="pack-error" data-code={error}>
            {collectionErrorText(error)}
          </p>
        )}
        {more > 0 && (
          <p className="pack-dialog__more" data-testid="pack-remaining" data-count={more}>
            {more === 1 ? t('pack.remainingOne') : t('pack.remaining', { n: more })}
          </p>
        )}
        <button
          type="button"
          className={`btn btn--quiet btn--small pack-dialog__later${
            phase === 'closed' ? '' : ' pack-dialog__later--hidden'
          }`}
          data-testid="pack-close"
          onClick={onClose}
          tabIndex={phase === 'closed' ? 0 : -1}
        >
          {t('pack.later')}
        </button>
      </div>
    </div>
  );
}
