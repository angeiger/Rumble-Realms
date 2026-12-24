import type { CardId } from '@rumble-realms/engine';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import type { OnlineMatchKind } from '@rumble-realms/shared';
import type { MatchEnding } from '../game/matchEnding.ts';
import type { TurnClock } from '../game/onlineTypes.ts';
import { t } from '../i18n/index.ts';
import { tn } from '../i18n/plural.ts';
import type { MatchReport } from '../game/store.ts';
import type { BattleSpeed, SessionSnapshot } from '../game/types.ts';
import { EdgeInsetsContext } from '../render/BattleCanvas.tsx';
import { NO_EDGE_INSETS, type EdgeInsets } from '../render/layout.ts';
import { CardDetail } from './CardDetail.tsx';
import { ActiveUpgrades } from './ActiveUpgrades.tsx';
import { cardName } from './CardView.tsx';
import { DraftBar, type InfoTarget } from './DraftBar.tsx';
import { SpecialInfo } from './SpecialInfo.tsx';
import { isSourceless } from './specialCards.ts';
import { DrumBadge } from './DrumBadge.tsx';
import { Hearts } from './Hearts.tsx';
import { CloseIcon } from './icons.tsx';
import { ResultView } from './ResultView.tsx';
import { TurnClockPill } from './TurnClock.tsx';
import { upgradeName } from './upgradeText.ts';

export interface BattleActions {
  play: (slot: number) => void;
  setSpeed: (speed: BattleSpeed) => void;
  leave: () => void;
  playAgain: () => void;
  retryReport?: () => void;
  /** Opens the reward pack of the match just won. */
  openPack?: (packId: string) => void;
  /** Online match: gives up the match (the leave dialog then offers it). */
  giveUp?: () => void;
}

/** What an online match adds to the battle screen (D-099). Absent in a bot match. */
export interface OnlineBattleProps {
  kind: OnlineMatchKind;
  /** null while a battle is shown and when the match is over. */
  clock: TurnClock | null;
  /** Realtime is connected and the last call reached the server. */
  connected: boolean;
  /** Missed picks in a row; 1 means: one more ends the match. */
  missed: { mine: number; theirs: number };
  /** Why the match ended early, if the app knows it (result screen). */
  ending?: MatchEnding | null;
  /** Only for tests: freezes the clock's "now". */
  now?: number;
}

export interface BattleViewProps {
  snapshot: SessionSnapshot;
  /** State of the report to the server, shown on the result screen. */
  report?: MatchReport;
  actions: BattleActions;
  /** The field (the canvas); fills the whole screen, header and cards lie over it (D-043). */
  field: ReactNode;
  /** Set during an online match: clock, notices, names without bot badge, other leave dialog. */
  online?: OnlineBattleProps;
  /** Set during the tutorial: its button instead of "leave", its end instead of the result. */
  tutorial?: { exit: ReactNode; end: ReactNode };
  /** Only for tests: the leave dialog is open. */
  initialLeaving?: boolean;
}

/** Notes under the header: missed turns and a lost connection. They push the field down instead of covering it. */
export function OnlineNotices({
  online,
}: {
  online: Pick<OnlineBattleProps, 'connected' | 'missed'>;
}): ReactElement | null {
  const { connected, missed } = online;
  if (connected && missed.mine === 0 && missed.theirs === 0) return null;
  return (
    <div className="battle__notices" data-testid="online-notices">
      {!connected && (
        <span
          className="online-notice online-notice--offline"
          data-testid="notice-offline"
          role="status"
        >
          {t('online.offline')}
        </span>
      )}
      {missed.mine > 0 && (
        <span
          className="online-notice online-notice--warn"
          data-testid="notice-missed-mine"
          role="alert"
        >
          {t('online.missed.mine')}
        </span>
      )}
      {missed.theirs > 0 && (
        <span className="online-notice" data-testid="notice-missed-theirs" role="status">
          {t('online.missed.theirs')}
        </span>
      )}
    </div>
  );
}

/** "X plays Y (n)" note for the most recent pick, plus a note about forfeited units. */
export function LastPickHint({ snapshot }: { snapshot: SessionSnapshot }): ReactElement | null {
  const pick = snapshot.lastPick;
  if (snapshot.phase !== 'draft' || pick === null) return null;
  const card = cardName(pick.card);
  const count = pick.spawned.length + pick.forfeited;
  const mine = pick.player === snapshot.me;
  const name = snapshot.players[pick.player].name;
  let text: string;
  if (pick.kind === 'upgrade') {
    const upgrade = upgradeName(pick.card, pick.upgrade ?? 0);
    text = mine
      ? t('hint.youUpgrade', { card, upgrade })
      : t('hint.opponentUpgrade', { name, card, upgrade });
  } else if (pick.kind === 'drum') {
    text = mine ? t('hint.youDrum') : t('hint.opponentDrum', { name });
  } else if (pick.kind === 'reinforce') {
    text = mine ? t('hint.youReinforce', { count }) : t('hint.opponentReinforce', { name, count });
  } else if (pick.kind === 'elite') {
    text = mine
      ? t('hint.youElite', { card, count })
      : t('hint.opponentElite', { name, card, count });
  } else if (pick.kind === 'double') {
    text = mine
      ? t('hint.youDouble', { card, count })
      : t('hint.opponentDouble', { name, card, count });
  } else {
    text = mine
      ? t('hint.youPlay', { card, count })
      : t('hint.opponentPlays', { name, card, count });
  }
  const key = `${snapshot.round}:${snapshot.picksLeft[0]}:${snapshot.picksLeft[1]}`;
  return (
    <div className="pick-hint" key={key} data-testid="pick-hint">
      <span
        className={`pick-hint__text pick-hint__text--p${pick.player === snapshot.me ? 'me' : 'opp'}`}
      >
        {text}
      </span>
      {pick.forfeited > 0 && (
        <span className="pick-hint__text pick-hint__text--warn">
          {pick.forfeited === 1
            ? t('hint.forfeitedOne')
            : t('hint.forfeited', { count: pick.forfeited })}
        </span>
      )}
    </div>
  );
}

export function RoundBanner({ snapshot }: { snapshot: SessionSnapshot }): ReactElement | null {
  const res = snapshot.roundResult;
  if (res === null) return null;
  const outcome =
    res.result.winner === 'draw' ? 'draw' : res.result.winner === snapshot.me ? 'win' : 'loss';
  return (
    <div className="round-banner-wrap">
      <div
        className={`round-banner round-banner--${outcome}`}
        data-testid="round-banner"
        data-outcome={outcome}
      >
        <span className="round-banner__title">{t(`round.${outcome}`)}</span>
        {res.result.reason === 'timeout' && (
          <span className="round-banner__reason">{t('round.timeout')}</span>
        )}
      </div>
    </div>
  );
}

/**
 * Measures the header (top) and a hidden probe that is as tall as the status line at the
 * bottom including the safe area; the field keeps clear of both (D-043).
 */
function useEdgeInsets(): {
  insets: EdgeInsets;
  headerRef: RefObject<HTMLElement | null>;
  probeRef: RefObject<HTMLDivElement | null>;
} {
  const headerRef = useRef<HTMLElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const [insets, setInsets] = useState<EdgeInsets>(NO_EDGE_INSETS);
  useLayoutEffect(() => {
    const header = headerRef.current;
    const probe = probeRef.current;
    if (header === null || probe === null) return;
    const measure = (): void => {
      // The header's scrim fades out over its last 14 px, so only part of it counts.
      const top = Math.max(0, header.offsetHeight - 6);
      const bottom = probe.offsetHeight;
      setInsets((cur) => (cur.top === top && cur.bottom === bottom ? cur : { top, bottom }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(probe);
    return () => observer.disconnect();
  }, []);
  return { insets, headerRef, probeRef };
}

/** Whole battle screen for one snapshot. Pure: all state of the game comes in via props. */
export function BattleView({
  snapshot,
  report,
  actions,
  field,
  online,
  tutorial,
  initialLeaving = false,
}: BattleViewProps): ReactElement {
  const [detail, setDetail] = useState<InfoTarget | null>(null);
  const [leaving, setLeaving] = useState(initialLeaving);
  const { insets, headerRef, probeRef } = useEdgeInsets();
  const { me, phase } = snapshot;
  const opp = me === 0 ? 1 : 0;
  const oppName = snapshot.players[opp].name;
  const inDraft = phase === 'draft';
  const showLoss = (phase === 'roundEnd' || phase === 'finished') && snapshot.roundResult !== null;
  const winner = snapshot.roundResult?.result.winner;
  const lostLife = (p: 0 | 1): boolean => showLoss && winner !== p;
  const myName = online !== undefined ? snapshot.players[me].name : t('battle.you');
  const level = (card: CardId): number => snapshot.players[me].levels[card] ?? 1;
  const livesPill = (
    <div className="lives-pill">
      <ActiveUpgrades
        masks={snapshot.activeUpgrades[me]}
        name={myName}
        team="own"
        testId="upgrades-me"
      />
      <DrumBadge count={snapshot.drums[me]} name={myName} testId="drums-me" />
      <Hearts
        lives={snapshot.lives[me]}
        breaking={lostLife(me)}
        size={16}
        testId="lives-me"
        label={tn('battle.livesOf', snapshot.lives[me], {
          name: myName,
          lives: snapshot.lives[me],
        })}
      />
      <span className="battle__name battle__name--me">{myName}</span>
    </div>
  );

  return (
    <main
      className="battle"
      data-testid="battle-screen"
      data-phase={phase}
      data-round={snapshot.round}
    >
      <div className="battle__field">
        <div className="battle__canvas">
          <EdgeInsetsContext.Provider value={insets}>{field}</EdgeInsetsContext.Provider>
        </div>
        <LastPickHint snapshot={snapshot} />
        {phase === 'roundEnd' && <RoundBanner snapshot={snapshot} />}
      </div>

      <div className="battle__bottom-probe" ref={probeRef} aria-hidden="true" />

      <header className="battle__header" ref={headerRef}>
        <div className="battle__who">
          <span className="battle__name">{oppName}</span>
          <div className="battle__heartline">
            <Hearts
              lives={snapshot.lives[opp]}
              breaking={lostLife(opp)}
              size={16}
              testId="lives-opponent"
              label={tn('battle.livesOf', snapshot.lives[opp], {
                name: oppName,
                lives: snapshot.lives[opp],
              })}
            />
            {snapshot.players[opp].isBot && <span className="bot-badge">{t('battle.bot')}</span>}
            <ActiveUpgrades
              masks={snapshot.activeUpgrades[opp]}
              name={oppName}
              team="enemy"
              testId="upgrades-opponent"
            />
            <DrumBadge count={snapshot.drums[opp]} name={oppName} testId="drums-opponent" />
          </div>
        </div>
        <span className="chip chip--round" data-testid="round-number">
          {t('battle.round', { round: snapshot.round })}
        </span>
        <button
          type="button"
          className="icon-btn icon-btn--speed"
          data-testid="speed-toggle"
          data-speed={snapshot.speed}
          aria-label={t('battle.speed')}
          onClick={() => actions.setSpeed(snapshot.speed === 1 ? 2 : 1)}
        >
          {t('battle.speedValue', { speed: snapshot.speed })}
        </button>
        {tutorial?.exit ?? (
          <button
            type="button"
            className="icon-btn"
            data-testid="leave-button"
            aria-label={t('battle.leave')}
            onClick={() => setLeaving(true)}
          >
            <CloseIcon />
          </button>
        )}
        {online !== undefined && phase !== 'finished' && <OnlineNotices online={online} />}
      </header>

      <div className="battle__bottom" data-draft={inDraft}>
        {inDraft ? (
          <DraftBar
            snapshot={snapshot}
            onPlay={actions.play}
            onInfo={setDetail}
            trailing={livesPill}
            clock={
              online?.clock != null ? (
                <TurnClockPill
                  clock={online.clock}
                  opponentName={oppName}
                  {...(online.now !== undefined ? { now: online.now } : {})}
                />
              ) : null
            }
          />
        ) : (
          <div className="draft__status draft__status--end">{livesPill}</div>
        )}
      </div>

      {detail !== null && isSourceless(detail.kind) && (
        <SpecialInfo kind={detail.kind} onClose={() => setDetail(null)} />
      )}
      {detail !== null && !isSourceless(detail.kind) && (
        <CardDetail
          card={detail.card}
          level={level(detail.card)}
          highlightUpgrade={detail.upgrade}
          elite={detail.kind === 'elite'}
          onClose={() => setDetail(null)}
        />
      )}

      {leaving && (
        <div className="modal" onClick={() => setLeaving(false)}>
          <div
            className="dialog dialog--small"
            role="alertdialog"
            aria-modal="true"
            aria-label={t(online ? 'online.leave.title' : 'battle.leaveTitle')}
            data-testid="leave-dialog"
            data-online={online !== undefined}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="dialog__title">
              {t(online ? 'online.leave.title' : 'battle.leaveTitle')}
            </h2>
            <p className="dialog__text">{t(online ? 'online.leave.text' : 'battle.leaveText')}</p>
            <div className={`dialog__buttons${online ? ' dialog__buttons--stack' : ''}`}>
              <button
                type="button"
                className="btn btn--blue"
                data-testid="leave-cancel"
                onClick={() => setLeaving(false)}
              >
                {t(online ? 'online.leave.stay' : 'battle.leaveCancel')}
              </button>
              <button
                type="button"
                className="btn"
                data-testid="leave-confirm"
                onClick={actions.leave}
              >
                {t(online ? 'online.leave.menu' : 'battle.leaveConfirm')}
              </button>
              {online !== undefined && actions.giveUp !== undefined && (
                <button
                  type="button"
                  className="btn btn--quiet"
                  data-testid="leave-giveup"
                  onClick={() => {
                    setLeaving(false);
                    actions.giveUp?.();
                  }}
                >
                  {t('online.leave.giveUp')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {phase === 'finished' && tutorial?.end}
      {phase === 'finished' && tutorial === undefined && (
        <ResultView
          snapshot={snapshot}
          {...(report !== undefined ? { report } : {})}
          {...(online !== undefined
            ? { online: { kind: online.kind, ending: online.ending ?? null } }
            : {})}
          onPlayAgain={actions.playAgain}
          onToTitle={actions.leave}
          {...(actions.retryReport !== undefined ? { onRetry: actions.retryReport } : {})}
          {...(actions.openPack !== undefined ? { onOpenPack: actions.openPack } : {})}
        />
      )}
    </main>
  );
}
