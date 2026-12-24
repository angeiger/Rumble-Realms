import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AppView } from '../App.tsx';
import type { SessionSnapshot } from '../game/types.ts';
import { createTutorialSession } from '../game/tutorialSession.ts';
import { fakePlayer, viewProps } from './fakes.ts';
import { hintStep, MenuHints, spareCard } from './MenuHints.tsx';
import { ProfileScreen } from './ProfileScreen.tsx';
import { click, find } from './testTree.ts';
import { TutorialCard } from './TutorialCard.tsx';
import { CoachBubble, TutorialEnd, TutorialView } from './TutorialScreen.tsx';

const noop = (): void => undefined;

function view(over: Partial<SessionSnapshot> = {}, replay = false): string {
  const session = createTutorialSession({ playerName: 'Anna', opponentName: 'Graf Tollpatsch' });
  return renderToString(
    <TutorialView
      snapshot={{ ...session.getSnapshot(), ...over }}
      field={<div />}
      actions={{ play: noop, setSpeed: noop }}
      replay={replay}
      onExit={noop}
    />,
  );
}

const roundResult = (winner: 0 | 1, lives: [number, number]) =>
  ({
    round: 1,
    lives,
    result: { winner, reason: 'elimination', ticks: 1, hp: [1, 0] },
  }) as unknown as SessionSnapshot['roundResult'];

describe('practice fight on the screen', () => {
  it('shows the battle with the mascot and the skip button instead of "leave"', () => {
    const html = view();
    expect(html).toContain('data-testid="battle-screen"');
    expect(html).toContain('data-testid="offer-card-0"');
    expect(html).toContain('data-testid="tutorial-skip"');
    expect(html).not.toContain('data-testid="leave-button"');
    expect(html).toContain('data-line="pick"');
    expect(html).toContain('Wähle eine Karte');
    expect(html).toContain('Graf Tollpatsch');
  });

  it('names lives and extra card as they are at that moment', () => {
    expect(view({ phase: 'battle', turn: null, offer: null })).toContain('ganz von allein');
    const lost = view({
      phase: 'roundEnd',
      turn: null,
      offer: null,
      lives: [3, 2],
      roundResult: roundResult(1, [3, 2]),
    });
    expect(lost).toContain('Diesmal bist du das!');
    const won = view({
      phase: 'roundEnd',
      turn: null,
      offer: null,
      lives: [4, 1],
      roundResult: roundResult(0, [4, 1]),
    });
    expect(won).toContain('Diesmal ist das Graf Tollpatsch.');
  });

  it('ends with its own screen: no result, no report, no "play again"', () => {
    const end = { phase: 'finished', turn: null, offer: null, winner: 0 } as const;
    const html = view({ ...end, lives: [4, 0], roundResult: roundResult(0, [4, 0]) });
    expect(html).toContain('data-testid="tutorial-end"');
    expect(html).toContain('Geschafft!');
    expect(html).toContain('Zu deinem ersten Pack');
    expect(html).not.toContain('data-testid="result-screen"');
    expect(html).not.toContain('data-testid="play-again"');
    expect(html).not.toContain('data-testid="coach"');
    expect(view(end, true)).toContain('Zum Menü');
    expect(view({ ...end, winner: 1 })).toContain('Übung beendet');
  });

  it('bubble and end react to a tap', () => {
    const tap = vi.fn();
    click(<CoachBubble line="auto" text="x" inDraft={false} onDone={tap} />, 'coach');
    click(<TutorialEnd won replay={false} onExit={tap} />, 'tutorial-end-next');
    expect(tap).toHaveBeenCalledTimes(2);
  });
});

describe('hints in the menu', () => {
  it('follow what the player does', () => {
    expect(hintStep('deck', 'battle', false)).toBe('deck');
    expect(hintStep('deck', 'deck', false)).toBe('swap');
    expect(hintStep('swap', 'deck', false)).toBe('swap');
    expect(hintStep('swap', 'deck', true)).toBe('fight');
    expect(hintStep('fight', 'deck', true)).toBe('fight');
    expect(hintStep('fight', 'battle', true)).toBe('over');
    // Back at the fight without having swapped: nobody is sent around again.
    expect(hintStep('swap', 'battle', false)).toBe('over');
  });

  it('name the new card, if there is one outside the deck', () => {
    const starter = fakePlayer({ deck: ['archer', 'knight', 'skeleton', 'healer'] });
    expect(spareCard(starter)).toBe('musketeer');
    expect(spareCard(fakePlayer())).toBeNull();
    const html = (player = starter): string =>
      renderToString(<MenuHints player={player} tab="deck" onTab={noop} onDone={noop} />);
    expect(html()).toContain('Musketier');
    expect(html()).toContain('data-testid="hints-skip"');
    expect(html(fakePlayer())).toContain('Zum Tauschen');
  });

  it('begin with the way to the deck, without an arrow as long as nothing is measured', () => {
    const html = renderToString(
      <MenuHints player={fakePlayer()} tab="battle" onTab={noop} onDone={noop} />,
    );
    expect(html).toContain('data-step="deck"');
    expect(html).not.toContain('hint-ring');
  });
});

describe('tutorial in the app', () => {
  const state = { due: false, active: false, hints: false, onHintsDone: noop };

  it('does not flash the menu before the practice fight opens', () => {
    const html = renderToString(<AppView {...viewProps({ tutorial: { ...state, due: true } })} />);
    expect(html).not.toContain('data-testid="tab-bar"');
    expect(html).not.toContain('data-testid="play-button"');
  });

  it('shows hints only in the menu and only when asked to', () => {
    const html = (over: Parameters<typeof viewProps>[0]): string =>
      renderToString(<AppView {...viewProps(over)} />);
    expect(html({ tutorial: { ...state, hints: true } })).toContain('data-testid="menu-hints"');
    expect(html({ tutorial: state })).not.toContain('data-testid="menu-hints"');
    expect(html({})).not.toContain('data-testid="menu-hints"');
    expect(html({ screen: 'battle', tutorial: { ...state, hints: true } })).not.toContain(
      'data-testid="menu-hints"',
    );
  });

  it('can be played again from the profile', () => {
    const { profile } = viewProps();
    const html = renderToString(
      <ProfileScreen {...profile} player={fakePlayer()} onReplayTutorial={noop} />,
    );
    expect(html).toContain('data-testid="tutorial-replay"');
    const replay = vi.fn();
    click(<TutorialCard onReplay={replay} />, 'tutorial-replay');
    expect(replay).toHaveBeenCalledOnce();
    expect(find(<TutorialCard onReplay={replay} />, 'tutorial-section')).not.toBeNull();
  });
});
