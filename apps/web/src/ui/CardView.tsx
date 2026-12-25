import type { CardId } from '@rumble-realms/engine';
import { CARDS, DOUBLE_FACTOR, unitCount, type OfferKind } from '@rumble-realms/engine';
import { useEffect, useRef, type CSSProperties, type PointerEvent, type ReactElement } from 'react';
import { t, type MessageKey } from '../i18n/index.ts';
import { formatNumber, getCardStats, type CardStats } from './cardStats.ts';
import { FigureImage } from './FigureImage.tsx';
import { upgradeName, upgradeText } from './upgradeText.ts';
import {
  championText,
  isSourceless,
  type SourcelessKind,
  sourcelessName,
  sourcelessText,
} from './specialCards.ts';
import {
  ClockIcon,
  CrownIcon,
  DamageIcon,
  DrumIcon,
  HealIcon,
  HpIcon,
  InfoIcon,
  RangeIcon,
  ReinforceIcon,
  SpeedIcon,
} from './icons.tsx';

/** Press duration that opens the detail view (SPEC 4.3). */
export const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 10;

export function cardName(card: CardId): string {
  return t(`card.${card}.name` as MessageKey);
}

export function rangeText(s: CardStats): string {
  if (s.rangeKind === 'melee') return t('detail.rangeMelee');
  if (s.rangeKind === 'fuse') return t('detail.rangeFuse', { value: formatNumber(s.range) });
  if (s.rangeKind === 'field') return t('detail.rangeField');
  return formatNumber(s.range);
}

/** The same on the small card, where the row has room for about twelve characters. */
function shortRange(s: CardStats): string {
  return s.rangeKind === 'field' ? t('card.rangeField') : rangeText(s);
}

/** Seconds between attacks; with rage the slowest and the fastest value, e.g. "1,4 → 0,6". */
export function intervalText(s: CardStats): string {
  if (s.interval === null) return '–';
  if (s.intervalFastest === null) return formatNumber(s.interval);
  return `${formatNumber(s.interval)} → ${formatNumber(s.intervalFastest)}`;
}

/** The same on the small card: without the rage, which has no room there. */
function shortInterval(s: CardStats): string {
  return intervalText({ ...s, intervalFastest: null });
}

/** Long press without a tap afterwards: `consumeClick()` tells the click handler to ignore it. */
export function useLongPress(onLongPress: () => void) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const origin = useRef({ x: 0, y: 0 });
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancel, []);
  return {
    handlers: {
      onPointerDown(e: PointerEvent) {
        cancel();
        fired.current = false;
        origin.current = { x: e.clientX, y: e.clientY };
        timer.current = window.setTimeout(() => {
          timer.current = null;
          fired.current = true;
          onLongPress();
        }, LONG_PRESS_MS);
      },
      onPointerMove(e: PointerEvent) {
        const dx = e.clientX - origin.current.x;
        const dy = e.clientY - origin.current.y;
        if (dx * dx + dy * dy > MOVE_TOLERANCE_PX * MOVE_TOLERANCE_PX) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
    },
    consumeClick(): boolean {
      const was = fired.current;
      fired.current = false;
      return was;
    },
  };
}

export interface CardViewProps {
  card: CardId;
  level: number;
  testId?: string;
  onTap?: () => void;
  onInfo?: () => void;
  /** Kind of the offer slot; default `spawn`. */
  kind?: OfferKind;
  /** Only for `upgrade`: which upgrade (0..2) the card activates. */
  upgrade?: number;
  /** Upgrades of this card already active in the match (bit mask), for the unit count. */
  activeMask?: number;
}

/**
 * An offer card: figure, name, count, key values, frame colour by rarity. A double pack has a
 * "x2" banner, an upgrade card shows the upgrade instead of the values (SPEC 4.5).
 */
export function CardView({
  card,
  level,
  testId,
  onTap,
  onInfo,
  kind = 'spawn',
  upgrade = 0,
  activeMask = 0,
}: CardViewProps): ReactElement {
  const def = CARDS[card];
  const s = getCardStats(card, level);
  const press = useLongPress(() => onInfo?.());
  const name = cardName(card);
  const isUpgrade = kind === 'upgrade';
  const isElite = kind === 'elite';
  // Drum and reinforcements are not about the deck card of the slot: show their own face.
  if (isSourceless(kind)) {
    return (
      <SourcelessCard kind={kind} testId={testId} onTap={onTap} onInfo={onInfo} press={press} />
    );
  }
  const count = unitCount(card, activeMask, kind === 'double');
  const label = isUpgrade
    ? `${t('card.upgradeOf', { unit: name })} – ${upgradeName(card, upgrade)}`
    : kind === 'double'
      ? `${t('card.double')}: ${name}`
      : isElite
        ? `${t('card.elite')}: ${name}. ${championText(card)}`
        : name;
  return (
    <div
      className={`card card--${def.rarity}${kind === 'double' ? ' card--double' : ''}${
        isElite ? ' card--elite' : ''
      }${isUpgrade ? ' card--upgrade' : ''}`}
      data-testid={testId}
      data-card={card}
      data-kind={kind}
      data-upgrade={isUpgrade ? upgrade : undefined}
      role="button"
      tabIndex={0}
      aria-label={label}
      {...press.handlers}
      onClick={() => {
        if (!press.consumeClick()) onTap?.();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onTap?.();
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {kind === 'double' && (
        <div className="card__ribbon" data-testid="card-double">
          <span>{`×${DOUBLE_FACTOR}`}</span> {t('card.double')}
        </div>
      )}
      {isElite && (
        <div className="card__ribbon card__ribbon--elite" data-testid="card-elite">
          <CrownIcon size={14} /> {t('card.elite')}
        </div>
      )}
      {isUpgrade && (
        <div className="card__ribbon card__ribbon--upgrade" data-testid="card-upgrade">
          {t('card.upgrade')}
        </div>
      )}
      <div className="card__art">
        <FigureImage card={card} />
        {!isUpgrade && <span className="card__level">{t('detail.level', { level })}</span>}
        {!isUpgrade && <span className="card__count">{`×${count}`}</span>}
        <button
          type="button"
          className="card__info"
          aria-label={t('draft.info', { name })}
          data-testid="card-info"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onInfo?.();
          }}
        >
          <InfoIcon size={18} />
        </button>
      </div>
      {isUpgrade ? (
        <>
          <div className="card__unit">{name}</div>
          <div
            className="card__upgrade-name"
            style={{ '--len': upgradeName(card, upgrade).length } as CSSProperties}
          >
            {upgradeName(card, upgrade)}
          </div>
          <p className="card__upgrade-text">{upgradeText(card, upgrade)}</p>
        </>
      ) : (
        <>
          <div className="card__name" style={{ '--len': name.length } as CSSProperties}>
            {name}
          </div>
          <div className="card__stats">
            <span className="chip">
              <HpIcon />
              {formatNumber(s.hp)}
            </span>
            <span className="chip">
              {s.effectKind === 'heal' ? <HealIcon /> : <DamageIcon />}
              {formatNumber(s.effect)}
            </span>
          </div>
          <div className="card__stats card__stats--more">
            <span className="chip">
              {/* A word speaks for itself; without the symbol it has enough room. */}
              {s.rangeKind === 'ranged' && <RangeIcon />}
              {shortRange(s)}
            </span>
            <span className="chip">
              <ClockIcon />
              {shortInterval(s)}
            </span>
            <span className="chip">
              <SpeedIcon />
              {formatNumber(s.speed)}
            </span>
          </div>
          {isElite && (
            <p className="card__champion" data-testid="card-champion">
              {championText(card)}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/**
 * War drum and reinforcements: an own picture, name and effect instead of the values of a unit
 * (the deck card of the slot has no effect there).
 */
function SourcelessCard({
  kind,
  testId,
  onTap,
  onInfo,
  press,
}: {
  kind: SourcelessKind;
  testId: string | undefined;
  onTap: (() => void) | undefined;
  onInfo: (() => void) | undefined;
  press: ReturnType<typeof useLongPress>;
}): ReactElement {
  const name = sourcelessName(kind);
  const text = sourcelessText(kind);
  return (
    <div
      className={`card card--special card--${kind}`}
      data-testid={testId}
      data-kind={kind}
      role="button"
      tabIndex={0}
      aria-label={`${name}. ${text}`}
      {...press.handlers}
      onClick={() => {
        if (!press.consumeClick()) onTap?.();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onTap?.();
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className={`card__ribbon card__ribbon--${kind}`} data-testid={`card-${kind}`}>
        {t(kind === 'drum' ? 'card.drum' : 'card.reinforce')}
      </div>
      <div className="card__art card__art--special">
        <span className="card__emblem" data-testid="card-emblem">
          {kind === 'drum' ? <DrumIcon size={64} /> : <ReinforceIcon size={64} />}
        </span>
        <button
          type="button"
          className="card__info"
          aria-label={t('draft.info', { name })}
          data-testid="card-info"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onInfo?.();
          }}
        >
          <InfoIcon size={18} />
        </button>
      </div>
      <div className="card__name" style={{ '--len': name.length } as CSSProperties}>
        {name}
      </div>
      <p className="card__upgrade-text">{text}</p>
    </div>
  );
}

/** Face-down card while the opponent chooses. */
export function CardBack(): ReactElement {
  return (
    <div className="card card--back" aria-label={t('draft.hiddenCard')} data-testid="card-back">
      <span className="card__qmark">?</span>
    </div>
  );
}
