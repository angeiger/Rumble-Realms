import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { setBackendForTests } from '../backend/index.ts';
import type { FriendsData, PublicPlayer } from '../backend/types.ts';
import de from '../i18n/de.json';
import en from '../i18n/en.json';
import { setLocale } from '../i18n/index.ts';
import { AppView } from '../App.tsx';
import { errorText } from './accountText.ts';
import { fakeBackend, fakePlayer, viewProps } from './fakes.ts';
import { FriendsLocalNotice, FriendsView, type FriendsViewProps } from './FriendsScreen.tsx';

afterEach(() => {
  setLocale('de');
  setBackendForTests(null);
});

const noop = (): void => undefined;
const pl = (id: string, username: string, elo: number, highestArena = 1): PublicPlayer => ({
  id,
  username,
  elo,
  highestArena,
});
const ME = pl('me', 'Anna', 1100);
const DATA: FriendsData = {
  friends: [pl('f1', 'Ben', 1300, 4), pl('f2', 'Cleo', 900)],
  incoming: [pl('i1', 'Emil', 1010)],
  outgoing: [pl('o1', 'Dora', 1020)],
};

const view = (over: Partial<FriendsViewProps> = {}): string =>
  renderToString(
    <FriendsView
      me={ME}
      status="ready"
      data={DATA}
      global={{ top: [pl('t1', 'Top', 1800), pl('t2', 'Zwei', 1700)], countAbove: 41 }}
      board="friends"
      loadError={null}
      actionError={null}
      busy={false}
      onBoard={noop}
      onRefresh={noop}
      onRequest={async () => null}
      onRespond={noop}
      onRemove={noop}
      {...over}
    />,
  );

describe('friends tab', () => {
  it('shows incoming requests with accept and decline', () => {
    const html = view();
    expect(html).toContain('data-testid="friend-incoming-i1"');
    expect(html).toContain('data-testid="friend-accept-i1"');
    expect(html).toContain('data-testid="friend-decline-i1"');
    expect(html).toContain('Annehmen');
    expect(html).toContain('Ablehnen');
    expect(html).toContain('Emil');
  });

  it('shows sent requests with withdraw', () => {
    const html = view();
    expect(html).toContain('data-testid="friend-outgoing-o1"');
    expect(html).toContain('data-testid="friend-withdraw-o1"');
    expect(html).toContain('Zurückziehen');
  });

  it('lists friends with name, Elo, arena and a remove button', () => {
    const html = view();
    expect(html).toMatch(/data-testid="friend-row-f1"[\s\S]*Ben[\s\S]*Elo 1300[\s\S]*Frostgipfel/);
    expect(html).toContain('data-testid="friend-remove-f1"');
    expect(html).not.toContain('data-testid="friend-remove-yes-f1"');
    expect(html).not.toContain('Herausfordern');
  });

  it('asks before removing a friend', () => {
    const html = view({ initialConfirmRemove: 'f1' });
    expect(html).toContain('Ben aus deiner Freundesliste entfernen?');
    expect(html).toContain('data-testid="friend-remove-yes-f1"');
    expect(html).toContain('data-testid="friend-remove-no-f1"');
  });

  it('hides empty request sections and explains an empty friend list', () => {
    const html = view({ data: { friends: [], incoming: [], outgoing: [] } });
    expect(html).not.toContain('data-testid="friends-incoming"');
    expect(html).not.toContain('data-testid="friends-outgoing"');
    expect(html).toContain('data-testid="friends-empty"');
  });

  it('has the add field for a username', () => {
    const html = view();
    expect(html).toContain('data-testid="friend-add-input"');
    expect(html).toContain('Freund hinzufügen');
    expect(html).toMatch(/data-testid="friend-add-submit"[^>]*disabled/);
  });

  it('shows the error of an action and of a failed load', () => {
    expect(view({ actionError: 'already_friends' })).toContain('Ihr seid schon befreundet.');
    expect(view({ loadError: 'unavailable', status: 'error' })).toContain('Keine Verbindung');
    expect(view()).not.toContain('data-testid="friends-error"');
  });

  it('disables the refresh button while loading', () => {
    expect(view({ status: 'loading' })).toMatch(/data-testid="friends-refresh"[^>]*disabled/);
    expect(view()).not.toMatch(/data-testid="friends-refresh"[^>]*disabled/);
  });
});

describe('leaderboard', () => {
  it('friends board: me and my friends by Elo with my row highlighted', () => {
    const html = view();
    const at = (id: string): number => html.indexOf(`data-testid="board-row-${id}"`);
    expect(at('f1')).toBeGreaterThan(-1);
    expect(at('f1')).toBeLessThan(at('me'));
    expect(at('me')).toBeLessThan(at('f2'));
    expect(html).toMatch(/board__row--me"[^>]*data-testid="board-row-me"[^>]*data-rank="2"/);
    expect(html).not.toContain('data-testid="board-my-rank"');
    expect(html).not.toContain('data-testid="board-row-t1"');
  });

  it('global board: the top list and, below it, my place when I am not in it', () => {
    const html = view({ board: 'global' });
    expect(html).toContain('data-testid="board-row-t1"');
    expect(html).not.toContain('data-testid="board-row-me"');
    expect(html).toMatch(/data-testid="board-my-rank"[^>]*>Dein Platz: 42</);
  });

  it('global board: no extra place when I am in the top list', () => {
    const html = view({
      board: 'global',
      global: { top: [ME, pl('t2', 'Zwei', 900)], countAbove: null },
    });
    expect(html).toContain('board__row--me');
    expect(html).not.toContain('data-testid="board-my-rank"');
  });

  it('equal Elo shares the place', () => {
    const html = view({ data: { friends: [pl('f1', 'Ben', 1100)], incoming: [], outgoing: [] } });
    expect(html).toMatch(/data-testid="board-row-f1"[^>]*data-rank="1"/);
    expect(html).toMatch(/data-testid="board-row-me"[^>]*data-rank="1"/);
  });

  it('says it is loading while the board data is missing', () => {
    expect(view({ data: null, status: 'loading' })).toContain('data-testid="board-loading"');
    expect(view({ board: 'global', global: null, status: 'loading' })).toContain(
      'data-testid="board-loading"',
    );
  });

  it('marks the chosen board', () => {
    expect(view({ board: 'global' })).toMatch(/aria-checked="true"[^>]*data-testid="board-global"/);
  });
});

describe('error texts', () => {
  const CODES = [
    'player_not_found',
    'friend_self',
    'already_friends',
    'request_pending',
    'friend_limit',
    'username_missing',
    'unavailable',
  ] as const;

  it('every friend error has its own German text', () => {
    const texts = CODES.map((c) => errorText(c));
    expect(new Set(texts).size).toBe(CODES.length);
    expect(texts).not.toContain(de['error.generic']);
  });

  it('every friend error has its own English text', () => {
    setLocale('en');
    const texts = CODES.map((c) => errorText(c));
    expect(new Set(texts).size).toBe(CODES.length);
    expect(texts).not.toContain(en['error.generic']);
    expect(view()).toContain('Accept');
    expect(view({ board: 'global' })).toContain('Your rank: 42');
  });

  it('de and en have the same friend keys', () => {
    const keys = (c: Record<string, string>): string[] =>
      Object.keys(c)
        .filter((k) =>
          /^(friends|board|tab\.friends|error\.(player|friend|already|request|username_missing))/.test(
            k,
          ),
        )
        .sort();
    expect(keys(en)).toEqual(keys(de));
    expect(keys(de).length).toBeGreaterThan(30);
  });
});

describe('local mode', () => {
  it('shows only the hint that friends and leaderboard are online-only', () => {
    const html = renderToString(<FriendsLocalNotice />);
    expect(html).toContain('data-testid="friends-local-note"');
    expect(html).toContain('nur online');
    expect(html).not.toContain('data-testid="friend-add-input"');
    expect(html).not.toContain('data-testid="leaderboard"');
  });

  it('the app shows the hint on the friends tab without social backend', () => {
    setBackendForTests(fakeBackend({ mode: 'local', social: null }));
    const html = renderToString(<AppView {...viewProps({ tab: 'friends' })} />);
    expect(html).toContain('data-testid="friends-local-note"');
    expect(html).toContain('data-tab="friends"');
  });

  it('the app shows the real tab with a social backend', () => {
    setBackendForTests(
      fakeBackend({
        social: {
          loadFriends: async () => DATA,
          loadTop: async () => [],
          countAbove: async () => 0,
        },
      }),
    );
    const html = renderToString(
      <AppView {...viewProps({ tab: 'friends', player: fakePlayer() })} />,
    );
    expect(html).toContain('data-testid="friend-add-form"');
    expect(html).not.toContain('data-testid="friends-local-note"');
  });
});
