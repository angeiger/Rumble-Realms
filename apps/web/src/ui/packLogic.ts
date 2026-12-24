/** Pure logic of the reward packs (SPEC 7.4, 9.5): which pack is next, what a reward says. */
import { CARDS, type CardId } from '@rumble-realms/engine';
import type { PackReward } from '@rumble-realms/shared';
import type { PackInfo } from '../backend/types.ts';
import { t } from '../i18n/index.ts';
import { tn } from '../i18n/plural.ts';

/** The pack to show first: the preferred one if it is still unopened, else the oldest. */
export function pickPack(packs: readonly PackInfo[], preferId: string | null): PackInfo | null {
  if (preferId !== null) {
    const preferred = packs.find((p) => p.id === preferId);
    if (preferred !== undefined) return preferred;
  }
  return packs[0] ?? null;
}

/** The pack after `doneId` was opened (the list may or may not still contain it); null if none. */
export function nextPack(packs: readonly PackInfo[], doneId: string): PackInfo | null {
  return packs.find((p) => p.id !== doneId) ?? null;
}

/** The welcome pack to open by itself, once per app start (SPEC 9.5); null if none or done. */
export function welcomeToOpen(packs: readonly PackInfo[], alreadyShown: boolean): PackInfo | null {
  if (alreadyShown) return null;
  return packs.find((p) => p.kind === 'welcome') ?? null;
}

export interface RewardLine {
  kind: PackReward['kind'];
  /** Main line, e.g. "+3 Kopien", "+80 Gold", "+2 Joker". */
  text: string;
  /** Only for card rewards: this card was not owned before. */
  isNew: boolean;
}

export function rewardLine(reward: PackReward, cardUnlocked: boolean): RewardLine {
  switch (reward.kind) {
    case 'cards':
      return {
        kind: 'cards',
        text: t(reward.copies === 1 ? 'pack.copiesOne' : 'pack.copies', { n: reward.copies }),
        isNew: cardUnlocked,
      };
    case 'gold':
      return { kind: 'gold', text: t('pack.gold', { n: reward.gold }), isNew: false };
    case 'jokers':
      return {
        kind: 'jokers',
        text: tn('pack.jokers', reward.jokers, { n: reward.jokers }),
        isNew: false,
      };
  }
}

export function packTitle(kind: PackInfo['kind']): string {
  return kind === 'welcome' ? t('pack.welcomeTitle') : t('pack.title');
}

/** Colour family of the light show: gold, joker, or the rarity of the card (matches the card frames). */
export type RewardTone = 'gold' | 'joker' | 'common' | 'rare' | 'epic';

export function rewardTone(reward: PackReward): RewardTone {
  if (reward.kind === 'gold') return 'gold';
  if (reward.kind === 'jokers') return 'joker';
  return CARDS[reward.card as CardId]?.rarity ?? 'common';
}

/** The number that is counted up: copies, gold or jokers. */
export function rewardAmount(reward: PackReward): number {
  switch (reward.kind) {
    case 'cards':
      return reward.copies;
    case 'gold':
      return reward.gold;
    case 'jokers':
      return reward.jokers;
  }
}

/** The same reward with another amount (for the count-up). */
export function withAmount(reward: PackReward, n: number): PackReward {
  switch (reward.kind) {
    case 'cards':
      return { ...reward, copies: n };
    case 'gold':
      return { ...reward, gold: n };
    case 'jokers':
      return { ...reward, jokers: n };
  }
}

/** Value of the count-up after `progress` (0..1): eased, never below 1 and never above the target. */
export function countUpValue(target: number, progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  const eased = 1 - (1 - p) * (1 - p);
  return Math.min(target, Math.max(1, Math.round(target * eased)));
}

export interface Particle {
  /** End offset in px from the chest centre. */
  dx: number;
  dy: number;
  /** Rotation in degrees while flying. */
  rot: number;
  /** Start delay in ms. */
  delay: number;
}

/** Sparks and confetti around the burst: a fan to the upper half, at most MAX_PARTICLES. */
export const MAX_PARTICLES = 16;
export function burstParticles(count: number): Particle[] {
  const n = Math.min(MAX_PARTICLES, Math.max(0, Math.floor(count)));
  const out: Particle[] = [];
  for (let i = 0; i < n; i++) {
    const angle = Math.PI * (0.08 + (0.84 * (i + 0.5)) / n); // 0..PI = upwards
    const dist = i % 2 === 0 ? 100 : 70;
    out.push({
      dx: Math.round(Math.cos(angle) * dist * 1.3),
      dy: -Math.round(Math.sin(angle) * dist),
      rot: (i % 2 === 0 ? 1 : -1) * (120 + i * 25),
      delay: (i % 4) * 30,
    });
  }
  return out;
}
