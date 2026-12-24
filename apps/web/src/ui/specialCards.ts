/** Texts and numbers of the special cards (SPEC 4.5), derived from the engine's values. */
import {
  CARDS,
  CHAMPION_HP_BPS,
  CHAMPION_POWER_BPS,
  DRUM_ATTACK_SPEED_BPS,
  REINFORCE_UNITS,
  type CardId,
  type OfferKind,
} from '@rumble-realms/engine';
import { t } from '../i18n/index.ts';

/** Kinds whose card has nothing to do with the deck card of the slot (no figure, no unit values). */
export type SourcelessKind = 'drum' | 'reinforce';

export function isSourceless(kind: OfferKind): kind is SourcelessKind {
  return kind === 'drum' || kind === 'reinforce';
}

/** "2" for 20000 basis points; "1.5" if the factor is not whole. */
function factorText(bps: number): string {
  return String(Math.round(bps / 100) / 100);
}

/** Short effect text of a drum or reinforcement card. */
export function sourcelessText(kind: SourcelessKind): string {
  return kind === 'drum'
    ? t('card.drum.text', { percent: DRUM_ATTACK_SPEED_BPS / 100 })
    : t('card.reinforce.text', { count: REINFORCE_UNITS });
}

export function sourcelessName(kind: SourcelessKind): string {
  return t(kind === 'drum' ? 'card.drum.name' : 'card.reinforce.name');
}

/** One line about the champion of an elite card; a healer's champion heals more instead. */
export function championText(card: CardId): string {
  const heals = CARDS[card].attack.kind === 'heal';
  return t(heals ? 'card.elite.textHeal' : 'card.elite.text', {
    hp: factorText(CHAMPION_HP_BPS),
    power: factorText(CHAMPION_POWER_BPS),
  });
}

/** Longer explanation for the detail view of an elite card. */
export function championNote(): string {
  return t('card.elite.note', {
    hp: factorText(CHAMPION_HP_BPS),
    power: factorText(CHAMPION_POWER_BPS),
  });
}
