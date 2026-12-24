import type { FriendshipStatus } from '@rumble-realms/shared';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
  type TouchEvent,
} from 'react';
import { getBackend } from '../backend/index.ts';
import type { FriendsData, PlayerState, PublicPlayer } from '../backend/types.ts';
import {
  useFriendsStore,
  type BoardKind,
  type FriendsStatus,
  type GlobalData,
} from '../game/friendsStore.ts';
import { friendsBoard, globalBoard, type RankedEntry } from '../game/leaderboard.ts';
import { t } from '../i18n/index.ts';
import { errorText, type UiErrorCode } from './accountText.ts';
import type { OnlineUi } from './OnlineDialogs.tsx';
import { arenaName } from './TitleScreen.tsx';

/** Pulling the list down further than this (px) at its top refreshes it. */
const PULL_DISTANCE = 90;

function selfOf(player: PlayerState): PublicPlayer {
  return {
    id: player.userId,
    username: player.username ?? '',
    elo: player.elo,
    highestArena: player.highestArena,
  };
}

/** Shown instead of the tab in local mode: there is no server (D-085). */
export function FriendsLocalNotice(): ReactElement {
  return (
    <main className="friends-screen" data-testid="friends-screen" data-mode="local">
      <h1 className="profile-screen__title">{t('friends.title')}</h1>
      <p className="friends-note" data-testid="friends-local-note">
        {t('friends.localOnly')}
      </p>
    </main>
  );
}

function Person({ player, extra }: { player: PublicPlayer; extra?: string }): ReactElement {
  return (
    <span className="friend-row__who">
      <span className="friend-row__name">{player.username}</span>
      <span className="friend-row__meta">
        {extra ?? `${t('friends.eloOf', { elo: player.elo })} · ${arenaName(player.highestArena)}`}
      </span>
    </span>
  );
}

function Board({
  entries,
  outsideRank,
  elo,
  loading,
}: {
  entries: RankedEntry[];
  outsideRank: number | null;
  elo: number;
  loading: boolean;
}): ReactElement {
  if (loading) {
    return (
      <p className="friends-note" data-testid="board-loading">
        {t('board.loading')}
      </p>
    );
  }
  return (
    <>
      <ol className="board" data-testid="board-list">
        {entries.map((e) => (
          <li
            key={e.player.id}
            className={`board__row${e.isMe ? ' board__row--me' : ''}`}
            data-testid={`board-row-${e.player.id}`}
            data-rank={e.rank}
            aria-current={e.isMe ? 'true' : undefined}
          >
            <span className="board__rank">{e.rank}</span>
            <span className="board__name">
              {e.player.username}
              {e.isMe && <span className="board__you"> ({t('board.you')})</span>}
            </span>
            <span className="board__elo">{e.player.elo}</span>
          </li>
        ))}
      </ol>
      {outsideRank !== null && (
        <p className="board__mine" data-testid="board-my-rank" data-elo={elo}>
          {t('board.myRank', { rank: outsideRank })}
        </p>
      )}
    </>
  );
}

/** What the friends tab needs to challenge friends (M5b). Absent in local mode. */
export interface FriendsOnline {
  /** Something online is going on (searching, waiting, opening): no second action. */
  busy: boolean;
  /** An open match (bot or online) blocks challenges until it is finished. */
  blocked: boolean;
  onChallenge: (friendId: string) => void;
  onInviteLink: () => void;
}

/** The two parts of the screen; only one is shown at a time. */
export type FriendsPart = 'friends' | 'board';

export interface FriendsViewProps {
  me: PublicPlayer;
  status: FriendsStatus;
  data: FriendsData | null;
  global: GlobalData | null;
  board: BoardKind;
  loadError: UiErrorCode | null;
  actionError: UiErrorCode | null;
  busy: boolean;
  onBoard: (board: BoardKind) => void;
  onRefresh: () => void;
  /** Resolves to the new state of the friendship, or null if it failed. */
  onRequest: (username: string) => Promise<FriendshipStatus | null>;
  onRespond: (playerId: string, accept: boolean) => void;
  /** Removes a friend or withdraws a sent request. */
  onRemove: (playerId: string) => void;
  /** Challenge buttons and the invitation link; absent in local mode. */
  online?: FriendsOnline;
  /** Only for tests. */
  initialConfirmRemove?: string | null;
  /** Only for tests: the part shown first. */
  initialPart?: FriendsPart;
}

/** The friends tab for a given state: add field, requests, friends and the leaderboard. */
export function FriendsView({
  me,
  status,
  data,
  global,
  board,
  loadError,
  actionError,
  busy,
  onBoard,
  onRefresh,
  onRequest,
  onRespond,
  onRemove,
  online,
  initialConfirmRemove = null,
  initialPart = 'friends',
}: FriendsViewProps): ReactElement {
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(initialConfirmRemove);
  const pull = useRef<{ x: number; y: number } | null>(null);
  const [part, setPart] = useState<FriendsPart>(initialPart);
  const loading = status === 'loading';

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const typed = name.trim();
    if (busy || typed === '') return;
    setNotice(null);
    const result = await onRequest(typed);
    if (result === null) return;
    setName('');
    setNotice(
      t(result === 'accepted' ? 'friends.add.accepted' : 'friends.add.sent', { name: typed }),
    );
  };

  // Pull down at the top of the list = refresh (a vertical gesture; sideways swipes change the tab).
  const onTouchStart = (e: TouchEvent<HTMLElement>): void => {
    const touch = e.touches[0];
    pull.current =
      touch && e.currentTarget.scrollTop <= 0 ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent<HTMLElement>): void => {
    const start = pull.current;
    const touch = e.changedTouches[0];
    pull.current = null;
    if (!start || !touch) return;
    const dy = touch.clientY - start.y;
    if (dy > PULL_DISTANCE && Math.abs(touch.clientX - start.x) < dy / 2 && !loading) onRefresh();
  };

  const friendsRows = friendsBoard(me, data?.friends ?? []);
  const globalRows = globalBoard(global?.top ?? [], me.id, global?.countAbove ?? null);
  const shown = board === 'friends' ? { entries: friendsRows, outsideRank: null } : globalRows;
  const boardLoading = board === 'global' ? global === null : data === null;
  const error = actionError ?? loadError;

  return (
    <main
      className="friends-screen"
      data-testid="friends-screen"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="friends-head">
        <h1 className="profile-screen__title">{t('friends.title')}</h1>
        <button
          type="button"
          className="btn btn--small btn--quiet"
          data-testid="friends-refresh"
          disabled={loading}
          onClick={onRefresh}
        >
          {loading ? t('friends.refreshing') : t('friends.refresh')}
        </button>
      </div>

      {error !== null && (
        <p className="field__error friends-error" data-testid="friends-error" role="alert">
          {errorText(error)}
        </p>
      )}

      {/* Friends and leaderboard are two parts: the board stays in reach with a long friend list. */}
      <div
        className="bot-picker__buttons friends-parts"
        role="radiogroup"
        aria-label={t('friends.title')}
      >
        {(['friends', 'board'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={id === part}
            className={`bot-picker__btn${id === part ? ' bot-picker__btn--on' : ''}`}
            data-testid={`friends-part-${id}`}
            onClick={() => setPart(id)}
          >
            {t(id === 'friends' ? 'friends.title' : 'board.title')}
          </button>
        ))}
      </div>

      {part === 'friends' && (
        <>
          <section className="profile-card">
            <h2 className="profile-card__title">{t('friends.add.title')}</h2>
            <form
              className="friend-add"
              data-testid="friend-add-form"
              onSubmit={(e) => void submit(e)}
            >
              <input
                className="field__input friend-add__input"
                data-testid="friend-add-input"
                type="text"
                value={name}
                maxLength={16}
                aria-label={t('friends.add.label')}
                placeholder={t('friends.add.label')}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="send"
                onChange={(e) => {
                  setName(e.target.value);
                  setNotice(null);
                }}
              />
              <button
                type="submit"
                className="btn btn--small"
                data-testid="friend-add-submit"
                disabled={busy || name.trim() === ''}
              >
                {t('friends.add.button')}
              </button>
            </form>
            {notice !== null && (
              <p
                className="field__status field__status--ok"
                data-testid="friend-add-notice"
                role="status"
              >
                {notice}
              </p>
            )}
          </section>

          {online !== undefined && (
            <section className="profile-card" data-testid="friends-online">
              <button
                type="button"
                className="btn btn--small btn--blue"
                data-testid="invite-link-button"
                disabled={online.busy || online.blocked}
                onClick={online.onInviteLink}
              >
                {t('online.inviteLink')}
              </button>
              {online.blocked && (
                <p className="friends-note" data-testid="friends-online-blocked">
                  {t('online.friendsBlocked')}
                </p>
              )}
            </section>
          )}

          {data !== null && data.incoming.length > 0 && (
            <section className="profile-card" data-testid="friends-incoming">
              <h2 className="profile-card__title">{t('friends.incoming')}</h2>
              <ul className="friend-list">
                {data.incoming.map((p) => (
                  <li key={p.id} className="friend-row" data-testid={`friend-incoming-${p.id}`}>
                    <Person player={p} />
                    <span className="friend-row__actions">
                      <button
                        type="button"
                        className="btn btn--small btn--blue"
                        data-testid={`friend-accept-${p.id}`}
                        disabled={busy}
                        onClick={() => onRespond(p.id, true)}
                      >
                        {t('friends.accept')}
                      </button>
                      <button
                        type="button"
                        className="btn btn--small btn--quiet"
                        data-testid={`friend-decline-${p.id}`}
                        disabled={busy}
                        onClick={() => onRespond(p.id, false)}
                      >
                        {t('friends.decline')}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="profile-card" data-testid="friends-list">
            <h2 className="profile-card__title">{t('friends.list')}</h2>
            {data !== null && data.friends.length === 0 && (
              <p className="friends-note" data-testid="friends-empty">
                {t('friends.empty')}
              </p>
            )}
            <ul className="friend-list">
              {(data?.friends ?? []).map((p) => (
                <li key={p.id} className="friend-row" data-testid={`friend-row-${p.id}`}>
                  <Person player={p} />
                  {confirmId === p.id ? null : (
                    <span className="friend-row__actions">
                      {online !== undefined && (
                        <button
                          type="button"
                          className="btn btn--small btn--blue"
                          data-testid={`friend-challenge-${p.id}`}
                          aria-label={t('online.challengeFriend', { name: p.username })}
                          disabled={online.busy || online.blocked}
                          onClick={() => online.onChallenge(p.id)}
                        >
                          {t('online.challenge')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn--small btn--quiet"
                        data-testid={`friend-remove-${p.id}`}
                        disabled={busy}
                        onClick={() => setConfirmId(p.id)}
                      >
                        {t('friends.remove')}
                      </button>
                    </span>
                  )}
                  {confirmId === p.id && (
                    <div
                      className="friend-confirm"
                      data-testid={`friend-confirm-${p.id}`}
                      role="alertdialog"
                    >
                      <p>{t('friends.removeAsk', { name: p.username })}</p>
                      <span className="friend-row__actions">
                        <button
                          type="button"
                          className="btn btn--small"
                          data-testid={`friend-remove-yes-${p.id}`}
                          disabled={busy}
                          onClick={() => {
                            setConfirmId(null);
                            onRemove(p.id);
                          }}
                        >
                          {t('friends.removeYes')}
                        </button>
                        <button
                          type="button"
                          className="btn btn--small btn--quiet"
                          data-testid={`friend-remove-no-${p.id}`}
                          onClick={() => setConfirmId(null)}
                        >
                          {t('friends.removeNo')}
                        </button>
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {data !== null && data.outgoing.length > 0 && (
            <section className="profile-card" data-testid="friends-outgoing">
              <h2 className="profile-card__title">{t('friends.outgoing')}</h2>
              <ul className="friend-list">
                {data.outgoing.map((p) => (
                  <li key={p.id} className="friend-row" data-testid={`friend-outgoing-${p.id}`}>
                    <Person player={p} extra={t('friends.eloOf', { elo: p.elo })} />
                    <button
                      type="button"
                      className="btn btn--small btn--quiet"
                      data-testid={`friend-withdraw-${p.id}`}
                      disabled={busy}
                      onClick={() => onRemove(p.id)}
                    >
                      {t('friends.withdraw')}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {part === 'board' && (
        <section className="profile-card" data-testid="leaderboard">
          <h2 className="profile-card__title">{t('board.title')}</h2>
          <div className="bot-picker__buttons" role="radiogroup" aria-label={t('board.title')}>
            {(['friends', 'global'] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={id === board}
                className={`bot-picker__btn${id === board ? ' bot-picker__btn--on' : ''}`}
                data-testid={`board-${id}`}
                onClick={() => onBoard(id)}
              >
                {t(id === 'friends' ? 'board.friends' : 'board.global')}
              </button>
            ))}
          </div>
          <Board
            entries={shown.entries}
            outsideRank={shown.outsideRank}
            elo={me.elo}
            loading={boardLoading}
          />
        </section>
      )}
    </main>
  );
}

/** "Freunde" tab: needs a server; in local mode only a notice (D-085). Loads whenever it becomes active. */
export function FriendsScreen({
  player,
  active,
  online,
}: {
  player: PlayerState;
  active: boolean;
  online?: OnlineUi;
}): ReactElement {
  const hasSocial = getBackend().social !== null;
  const store = useFriendsStore();
  const { refresh } = store;
  useEffect(() => {
    if (active && hasSocial) void refresh();
  }, [active, hasSocial, refresh]);
  if (!hasSocial) return <FriendsLocalNotice />;
  return (
    <FriendsView
      me={selfOf(player)}
      status={store.status}
      data={store.data}
      global={store.global}
      board={store.board}
      loadError={store.loadError}
      actionError={store.actionError}
      busy={store.busy}
      onBoard={store.setBoard}
      onRefresh={() => void refresh()}
      onRequest={store.request}
      onRespond={(id, accept) => void store.respond(id, accept)}
      onRemove={(id) => void store.remove(id)}
      {...(online?.available === true
        ? {
            online: {
              busy: online.phase !== 'idle',
              blocked: player.pendingMatch !== null || online.openMatch !== null,
              onChallenge: (friendId: string) => void online.challenge(friendId),
              onInviteLink: () => void online.createLink(),
            },
          }
        : {})}
    />
  );
}
