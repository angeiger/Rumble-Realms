import { BOT_LEVELS, botUpgradeMask, CARD_IDS, type BotLevelId } from '@rumble-realms/engine';
import { botProfileOf } from '@rumble-realms/shared';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { PlayerState } from '../backend/types.ts';
import { currentArena } from '../game/accountStore.ts';
import { BOT_LEVEL_IDS } from '../game/botStore.ts';
import type { StartError } from '../game/store.ts';
import type { OnlineState } from '../game/onlineTypes.ts';
import { t, type MessageKey } from '../i18n/index.ts';
import { warmArtStore } from '../render/artCache.ts';
import { preloadDrawings, preloadFigures } from '../render/figureImages.ts';
import type { TitleArt } from '../render/titleBackdrop.ts';
import { reloadForUpdate } from '../game/appUpdate.ts';
import { cardName } from './CardView.tsx';
import { FigureImage } from './FigureImage.tsx';
import { InstallCard } from './InstallCard.tsx';
import type { OnlineUi } from './OnlineDialogs.tsx';
import { maskIndices } from './upgradeText.ts';

/** Time after which the title screen loads the portraits of all cards. */
const PRELOAD_MS = 3000;

function upgradesText(count: number): string {
  if (count === 0) return t('botLevel.upgradesNone');
  return count === 1 ? t('botLevel.upgradesOne') : t('botLevel.upgradesMany', { count });
}

/**
 * The drawn backdrop of the arena (SPEC 10) as an image, ready after the first frame. Until then,
 * and where it cannot be drawn, the colour gradient of the arena stays. Returns the ref for the
 * element that gets the picture.
 */
export function useArenaBackdrop(arena: number) {
  const ref = useRef<HTMLElement>(null);
  const [art, setArt] = useState<TitleArt | null>(null);
  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let timer = 0;
    // After the first frame, and when the browser has time: the start must not wait for it.
    raf = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        const el = ref.current;
        if (el === null || cancelled) return;
        void import('../render/titleBackdrop.ts')
          .then((m) => m.titleBackdrop(el.clientWidth, el.clientHeight, arena))
          .then((next) => {
            if (!cancelled) setArt(next);
          })
          .catch(() => undefined);
      }, 150);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [arena]);
  return [ref, art] as const;
}

/** One button per bot level and a line with the card level of the chosen one (D-073). */
export function BotLevelPicker({
  value,
  onChange,
}: {
  value: BotLevelId;
  onChange: (level: BotLevelId) => void;
}): ReactElement {
  const info = BOT_LEVELS[value];
  return (
    <div className="bot-picker" data-testid="bot-picker">
      <span className="bot-picker__label" id="bot-picker-label">
        {t('title.botLevel')}
      </span>
      <div className="bot-picker__buttons" role="radiogroup" aria-labelledby="bot-picker-label">
        {BOT_LEVEL_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={id === value}
            className={`bot-picker__btn${id === value ? ' bot-picker__btn--on' : ''}`}
            data-testid={`bot-level-${id}`}
            onClick={() => onChange(id)}
          >
            {t(`botLevel.${id}`)}
          </button>
        ))}
      </div>
      <span className="bot-picker__info" data-testid="bot-level-info">
        {t('botLevel.info', {
          level: info.cardLevel,
          upgrades: upgradesText(maskIndices(botUpgradeMask(value)).length),
        })}
      </span>
    </div>
  );
}

/** Display name of an arena (SPEC 7.5). */
export function arenaName(arena: number): string {
  return t(`arena.${Math.min(5, Math.max(1, arena))}` as MessageKey);
}

/** Explains why a match could not be started; "engine_mismatch" offers a reload. */
export function StartErrorNotice({
  error,
  onReload,
}: {
  error: StartError;
  onReload: () => void;
}): ReactElement {
  if (error === 'engine_mismatch') {
    return (
      <div className="notice" data-testid="start-error" role="alert">
        <p>{t('title.engineMismatch')}</p>
        <button
          type="button"
          className="btn btn--small"
          data-testid="start-error-reload"
          onClick={onReload}
        >
          {t('title.reload')}
        </button>
      </div>
    );
  }
  return (
    <div className="notice" data-testid="start-error" role="alert">
      <p>{error === 'unavailable' ? t('title.noConnection') : t('title.startFailed')}</p>
    </div>
  );
}

interface OpenMatchBoxProps {
  title: string;
  askText: string;
  resumeLabel: string;
  forfeitLabel: string;
  /** Test ids: the box is `<prefix>-match`, its buttons `<prefix>-resume`, `-forfeit` and so on. */
  prefix: string;
  disabled: boolean;
  onResume: () => void;
  onForfeit: () => void;
  /** Only for tests. */
  initialConfirming?: boolean;
}

/** An unfinished match: resume it, or give up (asks first). */
function OpenMatchBox({
  title,
  askText,
  resumeLabel,
  forfeitLabel,
  prefix,
  disabled,
  onResume,
  onForfeit,
  initialConfirming = false,
}: OpenMatchBoxProps): ReactElement {
  const [confirming, setConfirming] = useState(initialConfirming);
  return (
    <div className="pending-match" data-testid={`${prefix}-match`}>
      <p className="pending-match__title">{title}</p>
      <button
        type="button"
        className="btn btn--big"
        data-testid={`${prefix}-resume`}
        disabled={disabled}
        onClick={onResume}
      >
        {resumeLabel}
      </button>
      {confirming ? (
        <div
          className="pending-match__ask"
          data-testid={`${prefix}-forfeit-ask`}
          role="alertdialog"
        >
          <p>{askText}</p>
          <div className="form-buttons">
            <button
              type="button"
              className="btn btn--small"
              data-testid={`${prefix}-forfeit-yes`}
              disabled={disabled}
              onClick={() => {
                setConfirming(false);
                onForfeit();
              }}
            >
              {t('pending.forfeitYes')}
            </button>
            <button
              type="button"
              className="btn btn--small btn--quiet"
              data-testid={`${prefix}-forfeit-no`}
              onClick={() => setConfirming(false)}
            >
              {t('pending.forfeitNo')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn--small btn--quiet"
          data-testid={`${prefix}-forfeit`}
          disabled={disabled}
          onClick={() => setConfirming(true)}
        >
          {forfeitLabel}
        </button>
      )}
    </div>
  );
}

/** The unfinished bot match: resume it, or give up (counts as a loss, asks first). */
export function PendingMatchBox({
  botName,
  disabled,
  onResume,
  onForfeit,
  initialConfirming = false,
}: {
  botName: string;
  disabled: boolean;
  onResume: () => void;
  onForfeit: () => void;
  /** Only for tests. */
  initialConfirming?: boolean;
}): ReactElement {
  return (
    <OpenMatchBox
      title={t('pending.title', { name: botName })}
      askText={t('pending.forfeitAsk')}
      resumeLabel={t('pending.resume')}
      forfeitLabel={t('pending.forfeit')}
      prefix="pending"
      disabled={disabled}
      onResume={onResume}
      onForfeit={onForfeit}
      initialConfirming={initialConfirming}
    />
  );
}

/** The unfinished online match (against a human or a bot from the queue): resume or give up. */
export function OnlineOpenMatchBox({
  match,
  disabled,
  onResume,
  onForfeit,
  initialConfirming = false,
}: {
  match: NonNullable<OnlineState['openMatch']>;
  disabled: boolean;
  onResume: () => void;
  onForfeit: () => void;
  /** Only for tests. */
  initialConfirming?: boolean;
}): ReactElement {
  const friendly = match.kind === 'friendly';
  return (
    <OpenMatchBox
      title={t(friendly ? 'online.open.friendly' : 'online.open.ranked', {
        name: match.opponentName,
      })}
      askText={t(friendly ? 'online.open.forfeitAskFriendly' : 'online.open.forfeitAsk')}
      resumeLabel={t('online.open.resume')}
      forfeitLabel={t('online.open.forfeit')}
      prefix="online-open"
      disabled={disabled}
      onResume={onResume}
      onForfeit={onForfeit}
      initialConfirming={initialConfirming}
    />
  );
}

export interface TitleScreenProps {
  player: PlayerState;
  botLevel: BotLevelId;
  onBotLevel: (level: BotLevelId) => void;
  /** `create_match` is running. */
  starting: boolean;
  startError: StartError | null;
  onPlay: () => void;
  onResume: () => void;
  onForfeit: () => void;
  /** Loads the new version (after "engine_mismatch"); defaults to the service-worker aware reload. */
  onReload?: () => void;
  /** Room below the fight button for other packages (e.g. "open packs"). */
  extra?: ReactNode;
  /**
   * The online store. With `available` the tab searches opponents ("Kampf!") and moves the bot
   * into a practice section; without it (local mode) the tab looks as it always did.
   */
  online?: OnlineUi;
  /** Only for tests. */
  initialConfirming?: boolean;
}

/** "Kampf" tab: arena, fight button (or the open match), bot level and a small view of the deck. */
export function TitleScreen({
  player,
  botLevel,
  onBotLevel,
  starting,
  startError,
  onPlay,
  onResume,
  onForfeit,
  onReload = () => void reloadForUpdate(),
  extra,
  online,
  initialConfirming,
}: TitleScreenProps): ReactElement {
  // Get the card figures ready while the player is still on the title screen. The start itself
  // only loads the pictures it shows; those of the other cards follow later.
  useEffect(() => {
    const early = window.setTimeout(() => preloadDrawings(CARD_IDS), 200);
    const late = window.setTimeout(() => preloadFigures(CARD_IDS), PRELOAD_MS);
    warmArtStore();
    return () => {
      window.clearTimeout(early);
      window.clearTimeout(late);
    };
  }, []);
  const arena = currentArena(player);
  const [backdropRef, backdrop] = useArenaBackdrop(arena);
  const pending = player.pendingMatch;
  const botName = pending ? (botProfileOf(pending.botProfile)?.name ?? t('battle.bot')) : '';
  const onlineOn = online?.available === true;
  const openMatch = onlineOn ? online.openMatch : null;
  // Search and practice wait while something online is going on, and while a match is open.
  const onlineBusy = onlineOn && online.phase !== 'idle';
  const lockReason: string | null = pending
    ? t('online.locked.bot', { name: botName })
    : openMatch
      ? t('online.locked.online')
      : null;

  const playButton = (label: string): ReactElement => (
    <button
      type="button"
      className={onlineOn ? 'btn' : 'btn btn--big'}
      data-testid="play-button"
      disabled={starting || onlineBusy}
      aria-busy={starting}
      onClick={onPlay}
    >
      {starting && <span className="spinner" data-testid="starting-spinner" aria-hidden="true" />}
      {starting ? t('title.starting') : label}
    </button>
  );

  return (
    <main
      ref={backdropRef}
      className={`title-screen${backdrop !== null ? ' title-screen--art' : ''}`}
      data-testid="title-screen"
      data-arena={arena}
      style={
        backdrop !== null
          ? ({
              '--title-art': `url("${backdrop.url}")`,
              '--title-fit': backdrop.fit,
              '--title-color': backdrop.color,
            } as CSSProperties)
          : undefined
      }
    >
      <div className="title-center">
        <p className="arena-name" data-testid="arena-name">
          {arenaName(arena)}
        </p>
        <h1 className="logo">{t('app.title')}</h1>
        {pending && (
          <PendingMatchBox
            botName={botName}
            disabled={starting || onlineBusy}
            onResume={onResume}
            onForfeit={onForfeit}
            initialConfirming={initialConfirming ?? false}
          />
        )}
        {openMatch && !pending && (
          <OnlineOpenMatchBox
            match={openMatch}
            disabled={onlineBusy}
            onResume={() => void online?.resume()}
            onForfeit={() => void online?.giveUp()}
            initialConfirming={initialConfirming ?? false}
          />
        )}
        {onlineOn && !openMatch && (
          <button
            type="button"
            className="btn btn--big"
            data-testid="search-button"
            disabled={starting || onlineBusy || lockReason !== null}
            onClick={() => void online.search()}
          >
            {t('title.fight')}
          </button>
        )}
        {onlineOn && pending && (
          <p className="online-lock" data-testid="search-locked">
            {lockReason}
          </p>
        )}
        {!onlineOn && !pending && playButton(t('title.fight'))}
        {startError !== null && <StartErrorNotice error={startError} onReload={onReload} />}
        {extra}
        {onlineOn ? (
          <section className="practice" data-testid="practice" aria-labelledby="practice-title">
            <h2 className="practice__title" id="practice-title">
              {t('title.practice')}
            </h2>
            <BotLevelPicker value={botLevel} onChange={onBotLevel} />
            {!pending && !openMatch && playButton(t('title.practiceStart'))}
            {openMatch && !pending && (
              <p className="online-lock" data-testid="practice-locked">
                {lockReason}
              </p>
            )}
          </section>
        ) : (
          <BotLevelPicker value={botLevel} onChange={onBotLevel} />
        )}
        <div className="mini-deck" data-testid="mini-deck" aria-label={t('title.yourDeck')}>
          {player.deck.map((card) => (
            <div className="mini-deck__card" key={card} data-card={card}>
              <FigureImage card={card} />
              <span className="mini-deck__name">{cardName(card)}</span>
              <span className="mini-deck__level">
                {t('detail.level', { level: player.cards[card]?.level ?? 1 })}
              </span>
            </div>
          ))}
        </div>
        {/* Last, so that it never pushes the choice of the opponent off a small screen. */}
        <InstallCard gamesPlayed={player.gamesPlayed} />
      </div>
    </main>
  );
}
