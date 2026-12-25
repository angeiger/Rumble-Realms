import {
  CHAMPION_HP_BPS,
  CHAMPION_POWER_BPS,
  DRUM_ATTACK_SPEED_BPS,
  REINFORCE_UNITS,
  CARDS,
  type OfferKind,
} from '@rumble-realms/engine';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { MatchEnding } from '../game/matchEnding.ts';
import type { SessionSnapshot } from '../game/types.ts';
import { setLocale } from '../i18n/index.ts';
import de from '../i18n/de.json';
import en from '../i18n/en.json';
import { BattleView, type BattleActions } from './BattleView.tsx';
import { CardDetail } from './CardDetail.tsx';
import { CardView } from './CardView.tsx';
import { DrumBadge } from './DrumBadge.tsx';
import { endingText } from './ResultView.tsx';
import { SpecialInfo } from './SpecialInfo.tsx';
import { championText, isSourceless, sourcelessText } from './specialCards.ts';

afterEach(() => setLocale('de'));

const noop = () => undefined;
const actions: BattleActions = { play: noop, setSpeed: noop, leave: noop, playAgain: noop };

function snap(patch: Partial<SessionSnapshot> = {}): SessionSnapshot {
  const player = (name: string, isBot: boolean) => ({
    name,
    isBot,
    deck: ['knight', 'healer', 'skeleton', 'bat'] as SessionSnapshot['players'][0]['deck'],
    levels: {},
    upgrades: {},
  });
  return {
    phase: 'draft',
    round: 2,
    me: 0,
    players: [player('Anna', false), player('Lady Knochenkralle', true)],
    lives: [4, 3],
    turn: 0,
    picksLeft: [2, 3],
    offer: [
      { kind: 'spawn', card: 'knight' },
      { kind: 'spawn', card: 'healer' },
      { kind: 'spawn', card: 'skeleton' },
    ],
    lastPick: null,
    roundResult: null,
    winner: null,
    speed: 1,
    activeUpgrades: [{}, {}],
    drums: [0, 0],
    ...patch,
  };
}

const view = (s: SessionSnapshot): string =>
  renderToString(<BattleView snapshot={s} actions={actions} field={<div />} />);

describe('special texts', () => {
  it('derives the percentages and factors from the engine values', () => {
    expect(sourcelessText('drum')).toContain(`${DRUM_ATTACK_SPEED_BPS / 100} %`);
    expect(sourcelessText('reinforce')).toContain(`+${REINFORCE_UNITS}`);
    for (const card of ['knight', 'healer'] as const) {
      expect(championText(card)).toContain(`×${CHAMPION_HP_BPS / 10000}`);
      expect(championText(card)).toContain(`×${CHAMPION_POWER_BPS / 10000}`);
    }
    expect(championText('knight')).toContain('Schaden');
    expect(championText('healer')).toContain('Heilung');
  });

  it('knows which kinds have no unit of their own', () => {
    const kinds: OfferKind[] = ['spawn', 'double', 'upgrade', 'elite', 'drum', 'reinforce'];
    expect(kinds.filter(isSourceless)).toEqual(['drum', 'reinforce']);
  });

  it('every new text exists in both languages and has the same placeholders', () => {
    const keys = Object.keys(de).filter((k) =>
      /^(card\.(elite|drum|reinforce)|hint\.(you|opponent)(Elite|Drum|Reinforce)|result\.reason\.|battle\.drumsCount)/.test(
        k,
      ),
    );
    expect(keys.length).toBeGreaterThan(15);
    const holes = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of keys) {
      const a = (de as Record<string, string>)[k];
      const b = (en as Record<string, string>)[k];
      expect(b, k).toBeTruthy();
      expect(holes(b ?? ''), k).toEqual(holes(a ?? ''));
    }
  });
});

describe('elite card', () => {
  it('has a crown ribbon, the normal count and a champion note', () => {
    const html = renderToString(<CardView card="knight" level={1} kind="elite" testId="c" />);
    expect(html).toContain('data-kind="elite"');
    expect(html).toContain('card--elite');
    expect(html).toContain('data-testid="card-elite"');
    expect(html).toContain('data-testid="card-champion"');
    expect(html).toContain('Champion: ×2 LP, ×2 Schaden');
    // The unit stays: name and values of the card, count not doubled.
    expect(html).toContain('Ritter');
    expect(html).toContain(`×${CARDS.knight.count}<`);
    expect(html).toContain('aria-label="Elite: Ritter.');
  });

  it('the detail view adds the champion note only for elite', () => {
    const plain = renderToString(<CardDetail card="knight" level={1} onClose={noop} />);
    expect(plain).not.toContain('detail-elite');
    const elite = renderToString(<CardDetail card="knight" level={1} onClose={noop} elite />);
    expect(elite).toContain('data-testid="detail-elite"');
    expect(elite).toContain('Champion');
  });
});

describe('war drum and reinforcements', () => {
  for (const kind of ['drum', 'reinforce'] as const) {
    it(`${kind}: own picture, name and text instead of the deck card`, () => {
      const html = renderToString(<CardView card="skeleton" level={3} kind={kind} testId="c" />);
      expect(html).toContain(`data-kind="${kind}"`);
      expect(html).toContain('data-testid="c"');
      expect(html).toContain('data-testid="card-emblem"');
      expect(html).toContain(kind === 'drum' ? 'Kriegstrommel' : 'Nachschub');
      expect(html).toContain('aria-label=');
      // Nothing of the replaced deck card shows.
      expect(html).not.toContain('Skelette');
      expect(html).not.toContain('data-card=');
      expect(html).not.toContain('card__count');
      expect(html).not.toContain('card__stats');
      expect(html).not.toContain('<img');
    });
  }

  it('texts follow the language', () => {
    setLocale('en');
    const html = renderToString(<CardView card="skeleton" level={1} kind="drum" />);
    expect(html).toContain('War drum');
    expect(html).toContain('20% faster');
  });

  it('the info dialog explains instead of showing unit details', () => {
    for (const kind of ['drum', 'reinforce'] as const) {
      const html = renderToString(<SpecialInfo kind={kind} onClose={noop} />);
      expect(html).toContain('data-testid="special-info"');
      expect(html).toContain(`data-kind="${kind}"`);
      expect(html).toContain('data-testid="special-info-close"');
      expect(html).not.toContain('card-detail');
    }
  });

  it('the draft bar shows them with the kind and no figure of the deck card', () => {
    const html = view(
      snap({
        offer: [
          { kind: 'elite', card: 'knight' },
          { kind: 'drum', card: 'healer' },
          { kind: 'reinforce', card: 'skeleton' },
        ],
      }),
    );
    expect(html).toMatch(/data-testid="offer-card-0"[^>]*data-kind="elite"/);
    expect(html).toMatch(/data-testid="offer-card-1"[^>]*data-kind="drum"/);
    expect(html).toMatch(/data-testid="offer-card-2"[^>]*data-kind="reinforce"/);
    expect(html).not.toContain('Heilerin');
    expect(html).not.toContain('Skelette');
  });
});

describe('hint "X plays Y"', () => {
  /** Only the hint: the offer of the default snapshot shows a knight as well. */
  const pick = (player: 0 | 1, kind: OfferKind, spawned: number[]): string => {
    const html = view(
      snap({ lastPick: { player, slot: 0, kind, card: 'knight', spawned, forfeited: 0 } }),
    );
    return /data-testid="pick-hint">(.*?)<\/div>/.exec(html)?.[1] ?? '';
  };
  it('names the elite card and its units', () => {
    expect(pick(0, 'elite', [1, 2])).toContain('Du spielst Elite Ritter (2)');
    expect(pick(1, 'elite', [1, 2])).toContain('Lady Knochenkralle spielt Elite Ritter (2)');
  });
  it('names the war drum, not the deck card', () => {
    expect(pick(0, 'drum', [])).toContain('Du spielst Kriegstrommel');
    expect(pick(1, 'drum', [])).toContain('Lady Knochenkralle spielt Kriegstrommel');
    expect(pick(0, 'drum', [])).not.toContain('Ritter');
  });
  it('names the reinforcements with the number of new units', () => {
    expect(pick(0, 'reinforce', [1, 2, 3])).toContain('Du spielst Nachschub (3)');
    expect(pick(1, 'reinforce', [1, 2, 3])).toContain('Lady Knochenkralle spielt Nachschub (3)');
    expect(pick(1, 'reinforce', [1, 2, 3])).not.toContain('Ritter');
  });
});

describe('drum badge in the header', () => {
  it('shows nothing without drums', () => {
    expect(renderToString(<DrumBadge count={0} name="Anna" testId="d" />)).toBe('');
    expect(view(snap())).not.toContain('drum-badge');
  });
  it('shows the count for each player', () => {
    const html = view(snap({ drums: [2, 1] }));
    expect(html).toMatch(/data-testid="drums-me"[^>]*data-count="2"/);
    expect(html).toMatch(/data-testid="drums-opponent"[^>]*data-count="1"/);
    expect(html).toContain('×2');
    expect(html).toContain('Du: 2 Kriegstrommel(n) in dieser Runde');
  });
});

describe('result: reason of an early end', () => {
  const t = (ending: MatchEnding | null, outcome: 'win' | 'loss' | 'draw') =>
    endingText(ending, outcome, 'Otto');
  it('says nothing for a match played out', () => {
    expect(t(null, 'win')).toBeNull();
    expect(endingText(undefined, 'loss', 'Otto')).toBeNull();
  });
  it('names the own give-up and missed turns', () => {
    expect(t({ reason: 'gaveUp', who: 'me' }, 'loss')).toBe('Du hast aufgegeben.');
    expect(t({ reason: 'missed', who: 'me' }, 'loss')).toBe('Zu viele verpasste Züge.');
    expect(t({ reason: 'missed', who: 'opponent' }, 'win')).toBe(
      'Otto hat zu viele Züge verpasst.',
    );
  });
  it('is careful when the app cannot know the reason', () => {
    expect(t({ reason: 'early', who: 'opponent' }, 'win')).toBe(
      'Otto hat das Match vorzeitig verlassen.',
    );
    expect(t({ reason: 'early', who: 'me' }, 'loss')).toBe('Das Match wurde vorzeitig beendet.');
    expect(t({ reason: 'early', who: null }, 'draw')).toBe('Das Match wurde vorzeitig beendet.');
    expect(t({ reason: 'abandoned', who: null }, 'draw')).toContain('abgebrochen');
  });

  it('the result screen shows it for an online match, and only then', () => {
    const finished = snap({ phase: 'finished', turn: null, offer: null, winner: 0 });
    const online = (ending: MatchEnding | null) =>
      renderToString(
        <BattleView
          snapshot={finished}
          actions={actions}
          field={<div />}
          online={{
            kind: 'ranked',
            clock: null,
            connected: true,
            missed: { mine: 0, theirs: 2 },
            ending,
          }}
        />,
      );
    const html = online({ reason: 'missed', who: 'opponent' });
    expect(html).toContain('data-testid="result-reason"');
    expect(html).toContain('Lady Knochenkralle hat zu viele Züge verpasst.');
    expect(online(null)).not.toContain('result-reason');
    expect(view(finished)).not.toContain('result-reason');
  });
});
