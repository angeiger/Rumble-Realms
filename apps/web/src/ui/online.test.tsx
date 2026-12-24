import { BOT_PROFILES } from '@rumble-realms/engine';
import { API_ERROR_CODES, type InviteInfo } from '@rumble-realms/shared';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppView } from '../App.tsx';
import type { MatchTicket } from '@rumble-realms/shared';
import type { OnlineStore } from '../game/onlineTypes.ts';
import type { SessionSnapshot } from '../game/types.ts';
import de from '../i18n/de.json';
import en from '../i18n/en.json';
import { setLocale, t, type MessageKey } from '../i18n/index.ts';
import { errorText } from './accountText.ts';
import { BattleView, OnlineNotices, type BattleActions } from './BattleView.tsx';
import { fakeOnline, fakePlayer, viewProps } from './fakes.ts';
import { click } from './testTree.ts';
import { FriendsView, type FriendsViewProps } from './FriendsScreen.tsx';
import {
  ChallengeBar,
  formatElapsed,
  HostDialog,
  OnlineBars,
  OnlineOverlays,
  SearchDialog,
  shareInvite,
} from './OnlineDialogs.tsx';
import { ResultView } from './ResultView.tsx';
import { TitleScreen } from './TitleScreen.tsx';
import { formatClock, secondsLeft, TurnClockPill } from './TurnClock.tsx';

afterEach(() => setLocale('de'));

const noop = (): void => undefined;

const invite = (over: Partial<InviteInfo> = {}): InviteInfo => ({
  id: 'inv1',
  code: 'ABCD2345',
  hostId: 'h1',
  hostName: 'Ben',
  toId: null,
  toName: null,
  expiresMs: 120_000,
  ...over,
});

const ticket = (botProfile: string): MatchTicket =>
  ({
    matchId: 'm1',
    seed: 1,
    engineVersion: 1,
    botLevel: 'easy',
    botProfile,
    player: { name: '', deck: [], levels: {}, upgrades: {} },
  }) as unknown as MatchTicket;

const title = (
  online: OnlineStore | undefined,
  over: Partial<Parameters<typeof TitleScreen>[0]> = {},
) =>
  renderToString(
    <TitleScreen
      player={fakePlayer()}
      botLevel="easy"
      onBotLevel={noop}
      starting={false}
      startError={null}
      onPlay={noop}
      onResume={noop}
      onForfeit={noop}
      {...(online ? { online } : {})}
      {...over}
    />,
  );

describe('battle tab: local mode', () => {
  it('looks as before when the server is not available', () => {
    for (const online of [undefined, fakeOnline({ available: false })]) {
      const html = title(online);
      expect(html).toContain('data-testid="play-button"');
      expect(html).toContain('Kampf!');
      expect(html).toContain('data-testid="bot-picker"');
      expect(html).not.toContain('search-button');
      expect(html).not.toContain('data-testid="practice"');
      expect(html).not.toContain('Gegen Bot üben');
    }
  });
});

describe('battle tab: online', () => {
  it('has "Kampf!" for the search and a separate section to practice against a bot', () => {
    const html = title(fakeOnline());
    expect(html).toMatch(/data-testid="search-button"[^>]*>Kampf!</);
    expect(html).not.toMatch(/data-testid="search-button"[^>]*disabled/);
    expect(html).toMatch(
      /<section[^>]*data-testid="practice"[\s\S]*Gegen Bot üben[\s\S]*bot-picker/,
    );
    expect(html).toMatch(/data-testid="play-button"[^>]*>Üben starten</);
    expect(html.indexOf('search-button')).toBeLessThan(html.indexOf('data-testid="practice"'));
  });

  it('locks the search with a reason while a bot match is open', () => {
    const profile = BOT_PROFILES[0];
    const html = title(fakeOnline(), {
      player: fakePlayer({ pendingMatch: ticket(profile?.id ?? '') }),
    });
    expect(html).toContain('data-testid="pending-match"');
    expect(html).toMatch(/data-testid="search-button"[^>]*disabled/);
    expect(html).toContain('data-testid="search-locked"');
    expect(html).toContain(`Du hast noch ein offenes Match gegen ${profile?.name}`);
    expect(html).not.toContain('Üben starten');
  });

  it('shows an open online match with resume and give up (asking first)', () => {
    const openMatch = { matchId: 'm9', kind: 'ranked' as const, opponentName: 'Cleo' };
    const html = title(fakeOnline({ openMatch }));
    expect(html).toContain('Du hast ein offenes Online-Match gegen Cleo');
    expect(html).toContain('data-testid="online-open-resume"');
    expect(html).toContain('data-testid="online-open-forfeit"');
    expect(html).not.toContain('data-testid="search-button"');
    expect(html).toContain('data-testid="practice-locked"');
    expect(html).not.toContain('data-testid="online-open-forfeit-ask"');
    const asking = title(fakeOnline({ openMatch }), { initialConfirming: true });
    expect(asking).toContain('data-testid="online-open-forfeit-ask"');
    expect(asking).toContain('Wirklich aufgeben? Das zählt als Niederlage.');
    expect(asking).toContain('data-testid="online-open-forfeit-yes"');
    const friendly = title(fakeOnline({ openMatch: { ...openMatch, kind: 'friendly' } }), {
      initialConfirming: true,
    });
    expect(friendly).toContain('Du hast einen offenen Freundschaftskampf gegen Cleo');
    expect(friendly).toContain('Der Freundschaftskampf ist dann zu Ende');
  });

  it('disables everything while the search or an opening is running', () => {
    const html = title(fakeOnline({ phase: 'searching', searchSince: 1 }));
    expect(html).toMatch(/data-testid="search-button"[^>]*disabled/);
    expect(html).toMatch(/data-testid="play-button"[^>]*disabled/);
  });
});

describe('search window', () => {
  it('shows the elapsed time, the bot hint and cancel', () => {
    const html = renderToString(<SearchDialog since={1000} now={8400} onCancel={noop} />);
    expect(html).toContain('Gegner wird gesucht');
    expect(html).toContain('Gesucht seit 0:07');
    expect(html).toContain('Nach 20 Sekunden spielst du gegen einen Bot');
    expect(html).toMatch(/data-testid="search-cancel"[^>]*>Abbrechen</);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
  });

  it('formats times', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(65_900)).toBe('1:05');
    expect(formatClock(1_200)).toBe('0:02');
    expect(formatClock(-5)).toBe('0:00');
    expect(secondsLeft(10_000, 4_100)).toBe(6);
    expect(secondsLeft(10_000, 20_000)).toBe(0);
  });

  it('opens over the menu while searching and cancels through the store', () => {
    const cancelSearch = vi.fn(async () => undefined);
    const online = fakeOnline({ phase: 'searching', searchSince: 5, cancelSearch });
    const tree = OnlineOverlays({ online }) as ReactElement<{ onCancel: () => void }>;
    expect(tree.type).toBe(SearchDialog);
    tree.props.onCancel();
    expect(cancelSearch).toHaveBeenCalledTimes(1);
    const html = renderToString(<AppView {...viewProps({ online })} />);
    expect(html).toContain('data-testid="search-dialog"');
  });
});

describe('own invitation (hosting)', () => {
  it('names the challenged friend and shows the time left', () => {
    const html = renderToString(
      <HostDialog invite={invite({ toId: 'f1', toName: 'Cleo' })} now={0} onCancel={noop} />,
    );
    expect(html).toContain('Warte auf Cleo');
    expect(html).toContain('data-kind="friend"');
    expect(html).toMatch(/Noch \d:\d\d/);
    expect(html).toContain('data-testid="host-cancel"');
    expect(html).not.toContain('data-testid="host-share"');
  });

  it('shows link and code for a link invitation, with share and cancel', () => {
    const html = renderToString(
      <HostDialog invite={invite()} origin="https://rr.example" now={0} onCancel={noop} />,
    );
    expect(html).toContain('Einladungslink');
    expect(html).toContain('data-kind="link"');
    expect(html).toContain('https://rr.example/join/ABCD2345');
    expect(html).toMatch(/data-testid="host-code">ABCD2345</);
    expect(html).toMatch(/data-testid="host-share"[^>]*>Link teilen</);
    expect(html).toMatch(/data-testid="host-cancel"[^>]*>Abbrechen</);
  });

  it('is shown in the hosting phase and cancels through the store', () => {
    const cancelInvite = vi.fn(async () => undefined);
    const online = fakeOnline({ phase: 'hosting', invite: invite(), cancelInvite });
    const tree = OnlineOverlays({ online }) as ReactElement<{ onCancel: () => void }>;
    expect(tree.type).toBe(HostDialog);
    tree.props.onCancel();
    expect(cancelInvite).toHaveBeenCalledTimes(1);
  });

  it('shares with the system dialog when there is one', async () => {
    const share = vi.fn(async () => undefined);
    const writeText = vi.fn(async () => undefined);
    const result = await shareInvite('https://x/join/A', 'hi', {
      share,
      clipboard: { writeText } as unknown as Clipboard,
    });
    expect(result).toBe('shared');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://x/join/A' }));
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies to the clipboard without a share dialog or when sharing breaks', async () => {
    const writeText = vi.fn(async () => undefined);
    const clipboard = { writeText } as unknown as Clipboard;
    const nav = { clipboard } as unknown as Pick<Navigator, 'share' | 'clipboard'>;
    expect(await shareInvite('https://x/join/A', 'hi', nav)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('https://x/join/A');
    const broken = {
      share: async () => {
        throw new DOMException('no', 'NotAllowedError');
      },
      clipboard,
    };
    expect(await shareInvite('https://x/join/B', 'hi', broken)).toBe('copied');
    expect(writeText).toHaveBeenLastCalledWith('https://x/join/B');
  });

  it('does not copy when the player closes the share dialog, and reports a failure', async () => {
    const writeText = vi.fn(async () => undefined);
    const clipboard = { writeText } as unknown as Clipboard;
    const aborted = {
      share: async () => {
        throw new DOMException('closed', 'AbortError');
      },
      clipboard,
    };
    expect(await shareInvite('u', 'hi', aborted)).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
    const denied = {
      clipboard: {
        writeText: async () => {
          throw new Error('denied');
        },
      } as unknown as Clipboard,
    } as unknown as Pick<Navigator, 'share' | 'clipboard'>;
    expect(await shareInvite('u', 'hi', denied)).toBe('failed');
  });
});

describe('incoming challenges', () => {
  const two = [
    invite({ id: 'c1', code: 'CODE0001', hostName: 'Emil' }),
    invite({ id: 'c2', code: 'CODE0002', hostName: 'Dora' }),
  ];

  it('shows the first challenge with accept and decline and counts the others', () => {
    const html = renderToString(
      <ChallengeBar challenges={two} busy={false} onAccept={noop} onDecline={noop} />,
    );
    expect(html).toContain('Emil fordert dich heraus!');
    expect(html).not.toContain('Dora');
    expect(html).toContain('und 1 weitere');
    expect(html).toMatch(/data-testid="challenge-accept"[^>]*>Annehmen</);
    expect(html).toMatch(/data-testid="challenge-decline"[^>]*>Ablehnen</);
    expect(
      renderToString(
        <ChallengeBar challenges={[]} busy={false} onAccept={noop} onDecline={noop} />,
      ),
    ).toBe('');
  });

  it('accepts with the code and declines with the id', () => {
    const accept = vi.fn(async () => undefined);
    const decline = vi.fn(async () => undefined);
    const tree = OnlineBars({ online: fakeOnline({ challenges: two, accept, decline }) });
    click(tree, 'challenge-accept');
    expect(accept).toHaveBeenCalledWith('CODE0001');
    click(tree, 'challenge-decline');
    expect(decline).toHaveBeenCalledWith('c1');
  });

  it('lies above all menu tabs, not in the battle', () => {
    const online = fakeOnline({ challenges: two });
    for (const tab of ['deck', 'battle', 'friends', 'profile'] as const) {
      const html = renderToString(<AppView {...viewProps({ tab, online })} />);
      expect(html).toContain('data-testid="challenge-bar"');
      expect(html.indexOf('data-testid="stat-bar"')).toBeLessThan(
        html.indexOf('data-testid="challenge-bar"'),
      );
      expect(html.indexOf('data-testid="challenge-bar"')).toBeLessThan(
        html.indexOf('data-testid="tab-bar"'),
      );
    }
    const battle = renderToString(<AppView {...viewProps({ screen: 'battle', online })} />);
    expect(battle).not.toContain('challenge-bar');
  });

  it('is hidden in local mode', () => {
    const html = renderToString(
      <AppView {...viewProps({ online: fakeOnline({ available: false, challenges: two }) })} />,
    );
    expect(html).not.toContain('challenge-bar');
  });

  it('shows the error of an online action and lets the player close it', () => {
    const clearError = vi.fn();
    const online = fakeOnline({ error: 'opponent_busy', clearError });
    const html = renderToString(<AppView {...viewProps({ online })} />);
    expect(html).toContain('data-testid="online-error"');
    expect(html).toContain('Dein Gegner kämpft gerade');
    click(OnlineBars({ online }), 'online-error-close');
    expect(clearError).toHaveBeenCalledTimes(1);
  });
});

describe('invitation by link', () => {
  it('asks before accepting once the player is in the menu', () => {
    const html = renderToString(
      <AppView {...viewProps({ online: fakeOnline({ joinCode: 'ABCD2345' }) })} />,
    );
    expect(html).toContain('data-testid="join-ask"');
    expect(html).toContain('Einladung annehmen?');
    expect(html).toContain('data-testid="join-accept"');
  });

  it('asks neither during the battle, nor signed out, nor over a pack dialog, nor in local mode', () => {
    const online = fakeOnline({ joinCode: 'ABCD2345' });
    expect(renderToString(<AppView {...viewProps({ screen: 'battle', online })} />)).not.toContain(
      'join-ask',
    );
    expect(
      renderToString(<AppView {...viewProps({ status: 'signedOut', player: null, online })} />),
    ).not.toContain('join-ask');
    expect(
      renderToString(
        <AppView
          {...viewProps({
            online,
            pack: { ...viewProps().pack, open: true },
            player: fakePlayer({
              packs: [{ id: 'p1', source: 'welcome' } as never],
            }),
          })}
        />,
      ),
    ).not.toContain('join-ask');
    expect(
      renderToString(
        <AppView {...viewProps({ online: fakeOnline({ available: false, joinCode: 'X' }) })} />,
      ),
    ).not.toContain('join-ask');
  });

  it('accepts with the code (and forgets it), or declines', () => {
    const accept = vi.fn(async () => undefined);
    const setJoinCode = vi.fn();
    const online = fakeOnline({ joinCode: 'ABCD2345', accept, setJoinCode });
    const ask = OnlineOverlays({ online }) as ReactElement<{
      onAccept: () => void;
      onDecline: () => void;
    }>;
    ask.props.onAccept();
    expect(setJoinCode).toHaveBeenCalledWith(null);
    expect(accept).toHaveBeenCalledWith('ABCD2345');
    setJoinCode.mockClear();
    ask.props.onDecline();
    expect(setJoinCode).toHaveBeenCalledWith(null);
    expect(accept).toHaveBeenCalledTimes(1);
  });

  it('shows a wait window while an invitation is accepted or a match opens', () => {
    for (const phase of ['joining', 'opening'] as const) {
      const html = renderToString(<AppView {...viewProps({ online: fakeOnline({ phase }) })} />);
      expect(html).toContain('data-testid="online-busy"');
    }
    const joining = renderToString(
      <AppView {...viewProps({ online: fakeOnline({ phase: 'joining', joinCode: 'X' }) })} />,
    );
    expect(joining).not.toContain('join-ask');
  });
});

describe('friends tab', () => {
  const noopAsync = async (): Promise<null> => null;
  const friends = {
    friends: [{ id: 'f1', username: 'Ben', elo: 1300, highestArena: 1 }],
    incoming: [],
    outgoing: [],
  };
  const view = (over: Partial<FriendsViewProps> = {}): string =>
    renderToString(
      <FriendsView
        me={{ id: 'me', username: 'Anna', elo: 1000, highestArena: 1 }}
        status="ready"
        data={friends}
        global={{ top: [], countAbove: 0 }}
        board="friends"
        loadError={null}
        actionError={null}
        busy={false}
        onBoard={noop}
        onRefresh={noop}
        onRequest={noopAsync}
        onRespond={noop}
        onRemove={noop}
        {...over}
      />,
    );

  it('has no challenge in local mode', () => {
    const html = view();
    expect(html).not.toContain('Herausfordern');
    expect(html).not.toContain('Freund per Link einladen');
  });

  it('offers "Herausfordern" per friend and the invitation link', () => {
    const html = view({
      online: { busy: false, blocked: false, onChallenge: noop, onInviteLink: noop },
    });
    expect(html).toMatch(/data-testid="friend-challenge-f1"[^>]*>Herausfordern</);
    expect(html).toContain('aria-label="Ben herausfordern"');
    expect(html).toMatch(/data-testid="invite-link-button"[^>]*>Freund per Link einladen</);
    expect(html).not.toMatch(/data-testid="friend-challenge-f1"[^>]*disabled/);
  });

  it('locks both while something is going on or a match is open', () => {
    const busy = view({
      online: { busy: true, blocked: false, onChallenge: noop, onInviteLink: noop },
    });
    expect(busy).toMatch(/data-testid="friend-challenge-f1"[^>]*disabled/);
    const blocked = view({
      online: { busy: false, blocked: true, onChallenge: noop, onInviteLink: noop },
    });
    expect(blocked).toMatch(/data-testid="invite-link-button"[^>]*disabled/);
    expect(blocked).toContain('data-testid="friends-online-blocked"');
  });
});

// --- Battle ---

const actions: BattleActions = { play: noop, setSpeed: noop, leave: noop, playAgain: noop };

function snap(patch: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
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
    ...patch,
  };
}

const onlineProps = (
  over: Partial<NonNullable<Parameters<typeof BattleView>[0]['online']>> = {},
) => ({
  kind: 'ranked' as const,
  clock: null,
  connected: true,
  missed: { mine: 0, theirs: 0 },
  ...over,
});

const battle = (
  s: SessionSnapshot,
  online: ReturnType<typeof onlineProps> | undefined,
  extra: Partial<Parameters<typeof BattleView>[0]> = {},
): string =>
  renderToString(
    <BattleView
      snapshot={s}
      actions={{ ...actions, giveUp: noop }}
      field={<div />}
      {...(online ? { online } : {})}
      {...extra}
    />,
  );

describe('battle screen: online', () => {
  it('shows both names and no bot badge against a human', () => {
    const html = battle(snap(), onlineProps());
    expect(html).toContain('>Anna<');
    expect(html).toContain('>Ben<');
    expect(html).not.toContain('bot-badge');
    expect(html).not.toContain('>Du<');
  });

  it('keeps the bot badge for a bot of the queue', () => {
    const s = snap({
      players: [snap().players[0], { ...snap().players[1], name: 'Goblin-Gustav', isBot: true }],
    });
    expect(battle(s, onlineProps())).toContain('bot-badge');
  });

  it('shows the own clock, and the opponent clock with another side', () => {
    const mine = battle(
      snap({ turn: 0 }),
      onlineProps({ clock: { mine: true, endsAt: 20_000 }, now: 8_000 }),
    );
    expect(mine).toContain('data-testid="turn-clock"');
    expect(mine).toContain('data-side="mine"');
    expect(mine).toContain('data-seconds="12"');
    expect(mine).toContain('Deine Zeit');
    expect(mine).toContain('aria-label="Noch 12 Sekunden für deinen Zug"');
    expect(mine).toContain('role="timer"');
    const theirs = battle(
      snap(),
      onlineProps({ clock: { mine: false, endsAt: 20_000 }, now: 8_000 }),
    );
    expect(theirs).toContain('data-side="theirs"');
    expect(theirs).toContain('Gegner');
    expect(theirs).toContain('aria-label="Noch 12 Sekunden für den Zug von Ben"');
  });

  it('turns urgent in the last 5 seconds', () => {
    const at = (seconds: number): string =>
      renderToString(
        <TurnClockPill
          clock={{ mine: true, endsAt: 10_000 }}
          opponentName="Ben"
          now={10_000 - seconds * 1000 + 100}
        />,
      );
    expect(at(6)).toContain('data-urgent="false"');
    expect(at(6)).not.toContain('turn-clock--urgent');
    expect(at(5)).toContain('data-urgent="true"');
    expect(at(5)).toContain('turn-clock--urgent');
    expect(at(1)).toContain('data-seconds="1"');
    expect(
      renderToString(
        <TurnClockPill clock={{ mine: true, endsAt: 1000 }} opponentName="B" now={9000} />,
      ),
    ).toContain('data-seconds="0"');
  });

  it('has no clock in a bot match, during a battle, or after the match', () => {
    expect(battle(snap(), undefined)).not.toContain('turn-clock');
    expect(battle(snap({ phase: 'battle', turn: null }), onlineProps())).not.toContain(
      'turn-clock',
    );
    expect(battle(snap({ phase: 'finished', turn: null, winner: 0 }), onlineProps())).not.toContain(
      'turn-clock',
    );
  });

  it('warns about missed turns of both sides', () => {
    const mine = battle(snap(), onlineProps({ missed: { mine: 1, theirs: 0 } }));
    expect(mine).toContain('Noch einmal verpasst und du verlierst');
    expect(mine).not.toContain('Gegner antwortet nicht');
    const theirs = battle(snap(), onlineProps({ missed: { mine: 0, theirs: 1 } }));
    expect(theirs).toContain('Gegner antwortet nicht');
    expect(theirs).not.toContain('verlierst');
    expect(battle(snap(), onlineProps())).not.toContain('data-testid="online-notices"');
  });

  it('shows the lost connection', () => {
    const html = battle(snap(), onlineProps({ connected: false }));
    expect(html).toContain('data-testid="notice-offline"');
    expect(html).toContain('Verbindung verloren');
    expect(
      renderToString(
        <OnlineNotices online={{ connected: true, missed: { mine: 0, theirs: 0 } }} />,
      ),
    ).toBe('');
  });

  it('puts the notices into the header so that nothing covers cards or field', () => {
    const html = battle(snap(), onlineProps({ connected: false }));
    const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
    expect(header).toContain('data-testid="online-notices"');
  });

  it('asks before leaving a running match: stay, back to menu, or give up', () => {
    const html = battle(snap(), onlineProps(), { initialLeaving: true });
    expect(html).toContain('data-testid="leave-dialog"');
    expect(html).toContain('Der Kampf läuft weiter, auch die Uhr');
    expect(html).toMatch(/data-testid="leave-cancel"[^>]*>Weiterspielen</);
    expect(html).toMatch(/data-testid="leave-confirm"[^>]*>Zurück ins Menü</);
    expect(html).toMatch(/data-testid="leave-giveup"[^>]*>Aufgeben</);
  });

  it('keeps the old dialog in a bot match', () => {
    const html = battle(snap(), undefined, { initialLeaving: true });
    expect(html).toContain('Das Match bleibt offen');
    expect(html).not.toContain('leave-giveup');
  });
});

describe('result: online', () => {
  const finished = snap({ phase: 'finished', turn: null, winner: 0 });
  const report = {
    state: 'done' as const,
    error: null,
    result: {
      ok: true as const,
      elo: 1016,
      eloDelta: 16,
      gold: 0,
      arenaUnlocked: false,
      packId: 'p1',
    },
  };

  it('shows no rating for a friendly match, but the names', () => {
    const html = renderToString(
      <ResultView
        snapshot={finished}
        report={report as never}
        online={{ kind: 'friendly' }}
        onPlayAgain={noop}
        onToTitle={noop}
      />,
    );
    expect(html).toContain('Freundschaftskampf: keine Wertung');
    expect(html).not.toContain('data-testid="result-elo"');
    expect(html).not.toContain('data-testid="result-pack"');
    expect(html).not.toContain('data-testid="result-open-pack"');
    expect(html).not.toContain('data-testid="play-again"');
    expect(html).toContain('data-testid="back-to-title"');
    expect(html).toContain('>Anna<');
    expect(html).toContain('>Ben<');
  });

  it('shows Elo and pack for a ranked match as before', () => {
    const html = renderToString(
      <ResultView
        snapshot={finished}
        report={report as never}
        online={{ kind: 'ranked' }}
        onPlayAgain={noop}
        onToTitle={noop}
        onOpenPack={noop}
      />,
    );
    expect(html).not.toContain('Freundschaftskampf');
    expect(html).toContain('data-testid="result-elo"');
    expect(html).toContain('Elo: +16 (jetzt 1016)');
    expect(html).toContain('data-testid="result-pack"');
    expect(html).toMatch(/data-testid="play-again"[^>]*>Neuer Gegner</);
  });

  it('is unchanged for a bot match', () => {
    const html = renderToString(
      <ResultView
        snapshot={finished}
        report={report as never}
        onPlayAgain={noop}
        onToTitle={noop}
      />,
    );
    expect(html).toMatch(/data-testid="play-again"[^>]*>Nochmal spielen</);
    expect(html).toContain('>Du<');
  });
});

describe('texts', () => {
  const ONLINE_CODES = [
    'match_pending',
    'opponent_busy',
    'invite_not_found',
    'invite_self',
    'not_your_turn',
    'bad_slot',
    'too_early',
    'match_over',
    'match_not_found',
    'engine_mismatch',
  ] as const;

  it('every new error code has its own plain text in German and English', () => {
    for (const code of ONLINE_CODES) expect(API_ERROR_CODES).toContain(code);
    for (const locale of ['de', 'en'] as const) {
      setLocale(locale);
      const generic = t('error.generic');
      for (const code of ONLINE_CODES) {
        expect(errorText(code), `${locale} ${code}`).not.toBe(generic);
      }
    }
  });

  it('German texts address the player with "du", not "Sie"', () => {
    for (const [key, value] of Object.entries(de)) {
      if (key.startsWith('online.') || key.startsWith('error.'))
        expect(value, key).not.toMatch(/\b(Sie|Ihnen|Ihre[mnrs]?)\b/);
    }
  });

  it('has every online key in both languages', () => {
    const keys = (Object.keys(de) as MessageKey[]).filter((k) => k.startsWith('online.'));
    expect(keys.length).toBeGreaterThan(30);
    for (const key of keys) expect(en[key], key).toBeTruthy();
  });
});
