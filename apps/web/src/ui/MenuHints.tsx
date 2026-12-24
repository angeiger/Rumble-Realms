/**
 * Up to three short hints in the menu after the first pack (SPEC 9.6): where the cards are, how
 * to swap one, and back to the fight. Nothing is blocked: the player may do what the hint says,
 * tap "next", or skip all of them. A target that is not there only costs the arrow.
 */
import { WELCOME_PACK, type CardId } from '@rumble-realms/engine';
import { useEffect, useRef, useState, type ReactElement, type RefObject } from 'react';
import type { PlayerState } from '../backend/types.ts';
import type { Tab } from '../game/store.ts';
import { t } from '../i18n/index.ts';
import { cardName } from './CardView.tsx';
import { Mascot } from './Mascot.tsx';

export type HintStep = 'deck' | 'swap' | 'fight' | 'over';

/** The step after what the player has done meanwhile. */
export function hintStep(step: HintStep, tab: Tab, deckChanged: boolean): HintStep {
  if (step === 'deck') return tab === 'deck' ? 'swap' : 'deck';
  if (step === 'over' || tab === 'battle') return 'over';
  return step === 'swap' && deckChanged ? 'fight' : step;
}

/** The card of the first pack, as long as the player owns it but does not play it; else null. */
export function newCard(player: PlayerState): CardId | null {
  const { card } = WELCOME_PACK;
  return player.cards[card] !== undefined && !player.deck.includes(card) ? card : null;
}

/** What the arrow points at. */
function targetOf(step: HintStep, fresh: CardId | null): Element | null {
  const byId = (id: string): Element | null => document.querySelector(`[data-testid="${id}"]`);
  if (step === 'deck') return byId('tab-deck');
  if (step === 'fight') return byId('tab-battle');
  const slotChosen = byId('deck-hint')?.getAttribute('data-slot');
  if (slotChosen === undefined || slotChosen === null || slotChosen === '') {
    return document.querySelector('.deck-slots');
  }
  return fresh === null ? byId('deck-grid') : byId(`deck-card-${fresh}`);
}

interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where the target lies inside `root`; null if it is missing or not completely in view. */
function spotOf(root: Element, target: Element | null): Spot | null {
  if (target === null) return null;
  const outer = root.getBoundingClientRect();
  const r = target.getBoundingClientRect();
  if (r.width === 0 || r.left < outer.left - 1 || r.right > outer.right + 1) return null;
  if (r.top < outer.top - 1 || r.bottom > outer.bottom + 1) return null;
  return {
    left: Math.round(r.left - outer.left),
    top: Math.round(r.top - outer.top),
    width: Math.round(r.width),
    height: Math.round(r.height),
  };
}

/** Scrolls the collection so that `target` is its first row: the bubble covers the rows below. */
function bringUp(target: Element | null): void {
  const list = target?.closest('.deck-grid-scroll');
  if (target === null || list === null || list === undefined) return;
  list.scrollTop += target.getBoundingClientRect().top - list.getBoundingClientRect().top - 8;
}

/** Follows the target frame by frame: the pages slide, and the next target depends on taps. */
function useSpot(root: RefObject<Element | null>, step: HintStep, fresh: CardId | null) {
  const [spot, setSpot] = useState<Spot | null>(null);
  useEffect(() => {
    let id = 0;
    let last: Element | null = null;
    const follow = (): void => {
      const target = targetOf(step, fresh);
      if (target !== last) {
        last = target;
        bringUp(target);
      }
      const next = root.current === null ? null : spotOf(root.current, target);
      setSpot((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
      id = window.requestAnimationFrame(follow);
    };
    id = window.requestAnimationFrame(follow);
    return () => window.cancelAnimationFrame(id);
  }, [root, step, fresh]);
  return spot;
}

function hintText(step: HintStep, fresh: CardId | null): string {
  if (step === 'deck') return t('tutorial.hint.deck');
  if (step === 'fight') return t('tutorial.hint.fight');
  return fresh === null
    ? t('tutorial.hint.swap')
    : t('tutorial.hint.swapNew', { card: cardName(fresh) });
}

export interface MenuHintsProps {
  player: PlayerState;
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** All hints seen or skipped. */
  onDone: () => void;
}

export function MenuHints({ player, tab, onTab, onDone }: MenuHintsProps): ReactElement | null {
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<HintStep>('deck');
  const [firstDeck] = useState(() => player.deck.join());
  const current = hintStep(step, tab, player.deck.join() !== firstDeck);
  if (current !== step) setStep(current);
  const fresh = newCard(player);
  const spot = useSpot(root, current, fresh);

  useEffect(() => {
    if (current === 'over') onDone();
  }, [current, onDone]);

  if (current === 'over') return null;
  const next = (): void => {
    if (current === 'deck') onTab('deck');
    else if (current === 'swap') setStep('fight');
    else onTab('battle');
  };
  return (
    <div className="hints" ref={root} data-testid="menu-hints" data-step={current}>
      {spot !== null && (
        <div className="hints__ring" data-testid="hint-ring" style={spot} aria-hidden="true">
          <svg
            className={`hints__arrow${spot.top < 90 ? ' hints__arrow--below' : ''}`}
            width="36"
            height="42"
            viewBox="0 0 44 52"
          >
            <path
              d="M15 4h14v22h11L22 48 4 26h11Z"
              fill="var(--gold)"
              stroke="var(--outline)"
              strokeWidth="4"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}
      <div className="hints__box">
        <Mascot size={64} />
        <div className="bubble bubble--hint">
          <span role="status" data-testid="hint-text">
            {hintText(current, fresh)}
          </span>
          <div className="hints__buttons">
            <button type="button" className="hints__skip" data-testid="hints-skip" onClick={onDone}>
              {t('tutorial.skip')}
            </button>
            <button
              type="button"
              className="btn btn--small btn--blue"
              data-testid="hints-next"
              onClick={next}
            >
              {t('tutorial.next')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
