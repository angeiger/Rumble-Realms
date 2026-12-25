/**
 * Harness /?harness=cards: the battle screen (without a field) with a fixed snapshot, to look at
 * the special offer cards, the drum symbol and the result reasons.
 * Query: offer=elite,drum,reinforce (kinds of the three cards), cards=bat,golem,tnt (their figures),
 * drums=2 (own war drums),
 * pick=drum|elite|reinforce (last pick of the opponent), result=missed|gaveUp|early (result screen),
 * info=drum|reinforce|elite (opens the explanation at once), lang=en.
 */
import { CARDS, type CardId, type OfferKind } from '@rumble-realms/engine';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { MatchEnding } from '../../game/matchEnding.ts';
import type { SessionSnapshot } from '../../game/types.ts';
import { chooseLocale } from '../../i18n/index.ts';
import { BattleView } from '../../ui/BattleView.tsx';

const KINDS: readonly OfferKind[] = ['spawn', 'double', 'elite', 'drum', 'reinforce'];
const CARDS_OF_SLOTS = ['knight', 'healer', 'skeleton'] as const;

function Harness() {
  const q = new URLSearchParams(window.location.search);
  const kinds = (q.get('offer') ?? 'elite,drum,reinforce')
    .split(',')
    .filter((k): k is OfferKind => KINDS.includes(k as OfferKind));
  const shown = (q.get('cards') ?? '').split(',').filter((id): id is CardId => id in CARDS);
  const pickKind = q.get('pick') as OfferKind | null;
  const result = q.get('result') as MatchEnding['reason'] | null;
  const player = (name: string, isBot: boolean) => ({
    name,
    isBot,
    deck: ['knight', 'healer', 'skeleton', 'bat'] as const,
    levels: {},
    upgrades: {},
  });
  const snapshot: SessionSnapshot = {
    phase: result === null ? 'draft' : 'finished',
    round: 3,
    me: 0,
    players: [
      player('Anna', false),
      player('Lady Knochenkralle', true),
    ] as unknown as SessionSnapshot['players'],
    lives: [3, result === null ? 2 : 0],
    turn: result === null ? 0 : null,
    picksLeft: [2, 2],
    offer:
      result === null
        ? (kinds.slice(0, 3).map((kind, i) => ({
            kind,
            card: shown[i] ?? CARDS_OF_SLOTS[i] ?? 'knight',
          })) as SessionSnapshot['offer'])
        : null,
    lastPick:
      pickKind === null
        ? null
        : { player: 1, slot: 0, kind: pickKind, card: 'archer', spawned: [1, 2, 3], forfeited: 0 },
    roundResult: null,
    winner: result === null ? null : 0,
    speed: 1,
    activeUpgrades: [{}, {}],
    drums: [Number(q.get('drums') ?? 0), Number(q.get('odrums') ?? 0)],
  };
  const ending: MatchEnding | null =
    result === null ? null : { reason: result, who: result === 'gaveUp' ? 'me' : 'opponent' };
  return (
    <BattleView
      snapshot={snapshot}
      actions={{
        play: () => undefined,
        setSpeed: () => undefined,
        leave: () => undefined,
        playAgain: () => undefined,
      }}
      field={<div style={{ position: 'absolute', inset: 0, background: '#4f8a3c' }} />}
      {...(result !== null
        ? {
            online: {
              kind: 'ranked' as const,
              clock: null,
              connected: true,
              missed: { mine: 0, theirs: 0 },
              ending,
            },
          }
        : {})}
    />
  );
}

export function mountCardsHarness(root: HTMLElement): void {
  document.body.style.margin = '0';
  if (new URLSearchParams(window.location.search).get('lang') === 'en') chooseLocale('en');
  createRoot(root).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
