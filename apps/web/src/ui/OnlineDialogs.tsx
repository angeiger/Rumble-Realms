/** Everything of the menu that belongs to online matches: search, invitations, challenges, errors. */
import { QUEUE_BOT_AFTER_MS } from '@rumble-realms/shared';
import { inviteLink, type OnlineStore } from '../game/onlineTypes.ts';
import { useState, type ReactElement } from 'react';
import type { InviteInfo } from '@rumble-realms/shared';
import { t } from '../i18n/index.ts';
import { errorText } from './accountText.ts';
import { formatClock, useNow } from './TurnClock.tsx';

/** What the online screens need: the state and the actions of the online store. */
export type OnlineUi = OnlineStore;

/** "m:ss" of a time that counts up (rounded down). */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const seconds = total % 60;
  return `${Math.floor(total / 60)}:${seconds < 10 ? '0' : ''}${seconds}`;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export function SearchDialog({
  since,
  onCancel,
  now,
}: {
  /** Start of the search on the scale of `performance.now()`. */
  since: number;
  onCancel: () => void;
  /** Only for tests: freezes "now". */
  now?: number;
}): ReactElement {
  const current = useNow(500, now);
  return (
    <div className="modal" data-testid="search-dialog">
      <div
        className="dialog dialog--small online-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="search-title"
      >
        <h2 className="dialog__title" id="search-title">
          {t('online.search.title')}
        </h2>
        <span className="spinner online-dialog__spinner" aria-hidden="true" />
        <p
          className="online-dialog__time"
          data-testid="search-elapsed"
          role="timer"
          aria-live="off"
        >
          {t('online.search.elapsed', { time: formatElapsed(current - since) })}
        </p>
        <p className="dialog__text" data-testid="search-hint">
          {t('online.search.hint', { seconds: Math.round(QUEUE_BOT_AFTER_MS / 1000) })}
        </p>
        <div className="dialog__buttons">
          <button type="button" className="btn" data-testid="search-cancel" onClick={onCancel}>
            {t('online.search.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Opening a match: a short wait without buttons. */
export function BusyDialog({ phase }: { phase: 'joining' | 'opening' }): ReactElement {
  return (
    <div className="modal" data-testid="online-busy" data-phase={phase}>
      <div className="dialog dialog--small online-dialog" role="status">
        <span className="spinner online-dialog__spinner" aria-hidden="true" />
        <p className="dialog__text">
          {t(phase === 'joining' ? 'online.joining' : 'online.opening')}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Own invitation
// ---------------------------------------------------------------------------

export type ShareResult = 'shared' | 'copied' | 'failed' | 'cancelled';

/** Shares the link with the system dialog if there is one, else copies it to the clipboard. */
export async function shareInvite(
  url: string,
  text: string,
  nav: Pick<Navigator, 'share' | 'clipboard'> = navigator,
): Promise<ShareResult> {
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ title: t('app.title'), text, url });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Sharing is not possible here after all: copy instead.
    }
  }
  try {
    await nav.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** The waiting window of the host: a friend (by name) or anybody (by link and code). */
export function HostDialog({
  invite,
  onCancel,
  origin = globalThis.location?.origin ?? '',
  now,
  share = shareInvite,
}: {
  invite: InviteInfo;
  onCancel: () => void;
  origin?: string;
  /** Only for tests: freezes "now". */
  now?: number;
  /** Only for tests. */
  share?: typeof shareInvite;
}): ReactElement {
  // `expiresMs` counts from the moment the invitation arrived here.
  const [endsAt] = useState(() => performance.now() + invite.expiresMs);
  const current = useNow(500, now);
  const [notice, setNotice] = useState<'copied' | 'failed' | null>(null);
  const forFriend = invite.toName !== null;
  const link = inviteLink(invite.code, origin);
  const title = forFriend
    ? t('online.host.friendTitle', { name: invite.toName ?? '' })
    : t('online.host.linkTitle');

  const onShare = async (): Promise<void> => {
    const result = await share(link, t('online.host.shareText'));
    setNotice(result === 'copied' ? 'copied' : result === 'failed' ? 'failed' : null);
  };

  return (
    <div className="modal" data-testid="host-dialog" data-kind={forFriend ? 'friend' : 'link'}>
      <div
        className="dialog dialog--small online-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="host-title"
      >
        <h2 className="dialog__title" id="host-title">
          {title}
        </h2>
        <span className="spinner online-dialog__spinner" aria-hidden="true" />
        <p className="dialog__text">
          {forFriend
            ? t('online.host.friendText', { name: invite.toName ?? '' })
            : t('online.host.linkText')}
        </p>
        {!forFriend && (
          <dl className="online-dialog__link">
            <dt>{t('online.host.link')}</dt>
            <dd className="host-link" data-testid="host-link">
              {link}
            </dd>
            <dt>{t('online.host.code')}</dt>
            <dd>
              <code className="host-code" data-testid="host-code">
                {invite.code}
              </code>
            </dd>
          </dl>
        )}
        <p
          className="online-dialog__time"
          data-testid="host-remaining"
          role="timer"
          aria-live="off"
        >
          {t('online.host.remaining', { time: formatClock(endsAt - current) })}
        </p>
        {notice !== null && (
          <p
            className={`field__status${notice === 'copied' ? ' field__status--ok' : ' field__error'}`}
            data-testid="host-notice"
            role="status"
          >
            {t(notice === 'copied' ? 'online.host.copied' : 'online.host.copyFailed')}
          </p>
        )}
        <div className="dialog__buttons online-dialog__buttons">
          {!forFriend && (
            <button
              type="button"
              className="btn btn--blue"
              data-testid="host-share"
              onClick={() => void onShare()}
            >
              {t('online.host.share')}
            </button>
          )}
          <button type="button" className="btn" data-testid="host-cancel" onClick={onCancel}>
            {t('online.host.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Invitation by link
// ---------------------------------------------------------------------------

/** Asks before a link `/join/<code>` is accepted. */
export function JoinAsk({
  onAccept,
  onDecline,
}: {
  onAccept: () => void;
  onDecline: () => void;
}): ReactElement {
  return (
    <div className="modal" data-testid="join-ask">
      <div
        className="dialog dialog--small"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="join-title"
      >
        <h2 className="dialog__title" id="join-title">
          {t('online.join.title')}
        </h2>
        <p className="dialog__text">{t('online.join.text')}</p>
        <div className="dialog__buttons">
          <button
            type="button"
            className="btn btn--blue"
            data-testid="join-accept"
            onClick={onAccept}
          >
            {t('friends.accept')}
          </button>
          <button
            type="button"
            className="btn btn--quiet"
            data-testid="join-decline"
            onClick={onDecline}
          >
            {t('friends.decline')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bars above the menu tabs
// ---------------------------------------------------------------------------

/** The first open challenge of a friend (newest first); more of them follow one after another. */
export function ChallengeBar({
  challenges,
  busy,
  onAccept,
  onDecline,
}: {
  challenges: InviteInfo[];
  busy: boolean;
  onAccept: (code: string) => void;
  onDecline: (inviteId: string) => void;
}): ReactElement | null {
  const first = challenges[0];
  if (first === undefined) return null;
  const more = challenges.length - 1;
  return (
    <div
      className="online-bar online-bar--challenge"
      data-testid="challenge-bar"
      data-invite-id={first.id}
      role="alert"
    >
      <p className="online-bar__text">
        <span className="online-bar__title" data-testid="challenge-text">
          {t('online.incoming', { name: first.hostName })}
        </span>
        {more > 0 && (
          <span className="online-bar__more" data-testid="challenge-more">
            {' '}
            {t('online.incomingMore', { count: more })}
          </span>
        )}
      </p>
      <span className="online-bar__actions">
        <button
          type="button"
          className="btn btn--small btn--blue"
          data-testid="challenge-accept"
          disabled={busy}
          onClick={() => onAccept(first.code)}
        >
          {t('friends.accept')}
        </button>
        <button
          type="button"
          className="btn btn--small btn--quiet"
          data-testid="challenge-decline"
          disabled={busy}
          onClick={() => onDecline(first.id)}
        >
          {t('friends.decline')}
        </button>
      </span>
    </div>
  );
}

/** The last failure of an online action, with a close button. */
export function OnlineErrorBar({
  error,
  onClose,
}: {
  error: NonNullable<OnlineUi['error']>;
  onClose: () => void;
}): ReactElement {
  return (
    <div className="online-bar online-bar--error" data-testid="online-error" role="alert">
      <p className="online-bar__text">{errorText(error)}</p>
      <button
        type="button"
        className="btn btn--small btn--quiet"
        data-testid="online-error-close"
        onClick={onClose}
      >
        {t('online.error.close')}
      </button>
    </div>
  );
}

/** Above all menu tabs, below the stat bar. Empty (and absent) when there is nothing to say. */
export function OnlineBars({ online }: { online: OnlineUi }): ReactElement | null {
  if (!online.available) return null;
  if (online.error === null && online.challenges.length === 0) return null;
  return (
    <div className="online-bars" data-testid="online-bars" aria-label={t('online.bars')}>
      {online.error !== null && <OnlineErrorBar error={online.error} onClose={online.clearError} />}
      <ChallengeBar
        challenges={online.challenges}
        busy={online.phase !== 'idle'}
        onAccept={(code) => void online.accept(code)}
        onDecline={(id) => void online.decline(id)}
      />
    </div>
  );
}

/** Windows over the whole menu: search, own invitation, opening a match, the question about a link. */
export function OnlineOverlays({
  online,
  packOpen = false,
}: {
  online: OnlineUi;
  /** The pack dialog is open: a link waits until it is closed. */
  packOpen?: boolean;
}): ReactElement | null {
  if (!online.available) return null;
  if (online.phase === 'searching' && online.searchSince !== null) {
    return <SearchDialog since={online.searchSince} onCancel={() => void online.cancelSearch()} />;
  }
  if (online.phase === 'hosting' && online.invite !== null) {
    return (
      <HostDialog
        key={online.invite.id}
        invite={online.invite}
        onCancel={() => void online.cancelInvite()}
      />
    );
  }
  if (online.phase === 'joining' || online.phase === 'opening') {
    return <BusyDialog phase={online.phase} />;
  }
  const code = online.joinCode;
  if (online.phase === 'idle' && code !== null && !packOpen) {
    return (
      <JoinAsk
        onAccept={() => {
          online.setJoinCode(null);
          void online.accept(code);
        }}
        onDecline={() => online.setJoinCode(null)}
      />
    );
  }
  return null;
}
