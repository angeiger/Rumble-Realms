/**
 * Clicks without a DOM: the components are called as plain functions with the hooks replaced by
 * stand-ins that give the initial state, then the `onClick` of a button is called.
 */
import { vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: (init: unknown) => [
      typeof init === 'function' ? (init as () => unknown)() : init,
      () => undefined,
    ],
    useEffect: () => undefined,
    useLayoutEffect: () => undefined,
    useRef: (value: unknown) => ({ current: value }),
  };
});

import { describe, expect, it } from 'vitest';
import type { SessionSnapshot } from '../game/types.ts';
import { BattleView } from './BattleView.tsx';
import { fakeOnline, fakePlayer } from './fakes.ts';
import { FriendsView } from './FriendsScreen.tsx';
import { HostDialog } from './OnlineDialogs.tsx';
import { TitleScreen } from './TitleScreen.tsx';
import { click, find } from './testTree.ts';

const noop = (): void => undefined;
const later = async (): Promise<void> => undefined;

const titleProps = (
  over: Partial<Parameters<typeof TitleScreen>[0]> = {},
): Parameters<typeof TitleScreen>[0] => ({
  player: fakePlayer(),
  botLevel: 'easy',
  onBotLevel: noop,
  starting: false,
  startError: null,
  onPlay: noop,
  onResume: noop,
  onForfeit: noop,
  ...over,
});

describe('battle tab wiring', () => {
  it('starts the search from "Kampf!" and a bot match from the practice button', () => {
    const search = vi.fn(later);
    const onPlay = vi.fn();
    const tree = TitleScreen(titleProps({ onPlay, online: fakeOnline({ search }) }));
    click(tree, 'search-button');
    expect(search).toHaveBeenCalledTimes(1);
    expect(onPlay).not.toHaveBeenCalled();
    click(tree, 'play-button');
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('local mode: the one button starts the bot match', () => {
    const onPlay = vi.fn();
    const tree = TitleScreen(titleProps({ onPlay }));
    expect(find(tree, 'search-button')).toBeNull();
    click(tree, 'play-button');
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('resumes and gives up an open online match through the online store', () => {
    const resume = vi.fn(later);
    const giveUp = vi.fn(later);
    const online = fakeOnline({
      resume,
      giveUp,
      openMatch: { matchId: 'm9', kind: 'ranked', opponentName: 'Cleo' },
    });
    click(TitleScreen(titleProps({ online })), 'online-open-resume');
    expect(resume).toHaveBeenCalledTimes(1);
    // Give up asks first: the answer "yes" only exists once the question is open.
    const asking = TitleScreen(titleProps({ online, initialConfirming: true }));
    click(asking, 'online-open-forfeit-yes');
    expect(giveUp).toHaveBeenCalledTimes(1);
  });
});

describe('friends wiring', () => {
  it('challenges the friend and opens the invitation link', () => {
    const onChallenge = vi.fn();
    const onInviteLink = vi.fn();
    const tree = FriendsView({
      me: { id: 'me', username: 'Anna', elo: 1000, highestArena: 1 },
      status: 'ready',
      data: {
        friends: [{ id: 'f1', username: 'Ben', elo: 1300, highestArena: 1 }],
        incoming: [],
        outgoing: [],
      },
      global: { top: [], countAbove: 0 },
      board: 'friends',
      loadError: null,
      actionError: null,
      busy: false,
      onBoard: noop,
      onRefresh: noop,
      onRequest: async () => null,
      onRespond: noop,
      onRemove: noop,
      online: { busy: false, blocked: false, onChallenge, onInviteLink },
    });
    click(tree, 'friend-challenge-f1');
    expect(onChallenge).toHaveBeenCalledWith('f1');
    click(tree, 'invite-link-button');
    expect(onInviteLink).toHaveBeenCalledTimes(1);
  });
});

describe('host window wiring', () => {
  it('shares the link and shows what happened', async () => {
    const share = vi.fn(async () => 'copied' as const);
    const tree = HostDialog({
      invite: {
        id: 'i1',
        code: 'ABCD2345',
        hostId: 'h',
        hostName: 'Anna',
        toId: null,
        toName: null,
        expiresMs: 1000,
      },
      origin: 'https://rr.example',
      onCancel: noop,
      share,
    });
    click(tree, 'host-share');
    await Promise.resolve();
    expect(share).toHaveBeenCalledWith('https://rr.example/join/ABCD2345', expect.any(String));
  });
});

describe('battle wiring', () => {
  const snapshot: SessionSnapshot = {
    phase: 'draft',
    round: 1,
    me: 0,
    players: [
      {
        name: 'Anna',
        isBot: false,
        deck: ['archer', 'knight', 'skeleton', 'healer'],
        levels: {},
        upgrades: {},
      },
      {
        name: 'Ben',
        isBot: false,
        deck: ['skeleton', 'bat', 'archer', 'healer'],
        levels: {},
        upgrades: {},
      },
    ],
    lives: [4, 4],
    turn: 1,
    picksLeft: [2, 2],
    offer: null,
    lastPick: null,
    roundResult: null,
    winner: null,
    speed: 1,
    activeUpgrades: [{}, {}],
    drums: [0, 0],
  };

  it('gives up or goes back to the menu from the leave dialog', () => {
    const giveUp = vi.fn();
    const leave = vi.fn();
    const tree = BattleView({
      snapshot,
      actions: { play: noop, setSpeed: noop, leave, playAgain: noop, giveUp },
      field: null,
      online: { kind: 'ranked', clock: null, connected: true, missed: { mine: 0, theirs: 0 } },
      initialLeaving: true,
    });
    click(tree, 'leave-confirm');
    expect(leave).toHaveBeenCalledTimes(1);
    expect(giveUp).not.toHaveBeenCalled();
    click(tree, 'leave-giveup');
    expect(giveUp).toHaveBeenCalledTimes(1);
  });
});
