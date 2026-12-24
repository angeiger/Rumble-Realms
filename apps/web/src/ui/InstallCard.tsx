import { useState, type ReactElement } from 'react';
import { useAccountStore } from '../game/accountStore.ts';
import {
  installMethod,
  shouldShowMenuCard,
  useInstallStore,
  useStandaloneWatch,
} from '../game/installPrompt.ts';
import { t } from '../i18n/index.ts';
import { useLocale } from '../i18n/useLocale.ts';

export interface InstallCardViewProps {
  method: 'prompt' | 'ios';
  /** A guest account lives in this browser only; the installed app has its own storage on iOS. */
  guest: boolean;
  /** "menu": dismissable; "profile": a plain entry that stays. */
  variant: 'menu' | 'profile';
  onInstall: () => void;
  onDismiss: () => void;
}

/** The card itself: pure, so that it can be tested without browser APIs. */
export function InstallCardView({
  method,
  guest,
  variant,
  onInstall,
  onDismiss,
}: InstallCardViewProps): ReactElement {
  return (
    <section
      className={`install-card install-card--${variant}`}
      data-testid={`install-card-${variant}`}
      aria-label={t('install.title')}
    >
      <div className="install-card__body">
        <h2 className="install-card__title">{t('install.title')}</h2>
        {method === 'prompt' ? (
          <p className="install-card__text">{t('install.promptText')}</p>
        ) : (
          <>
            <p className="install-card__text" data-testid="install-ios-steps">
              {t('install.iosSteps')}
            </p>
            {guest && (
              <p className="install-card__text install-card__warn" data-testid="install-guest-note">
                {t('install.iosGuest')}
              </p>
            )}
          </>
        )}
        {method === 'prompt' && (
          <button
            type="button"
            className="btn btn--small install-card__button"
            data-testid="install-button"
            onClick={onInstall}
          >
            {t('install.button')}
          </button>
        )}
      </div>
      {variant === 'menu' && (
        <button
          type="button"
          className="install-card__close"
          data-testid="install-dismiss"
          aria-label={t('install.dismiss')}
          onClick={onDismiss}
        >
          <span aria-hidden="true">×</span>
        </button>
      )}
    </section>
  );
}

function useCardData(): { method: 'prompt' | 'ios' | null; guest: boolean } {
  useLocale();
  useStandaloneWatch();
  const store = useInstallStore();
  const guest = useAccountStore((s) => s.user?.isGuest ?? false);
  return {
    method: installMethod({ ...store, canPrompt: store.deferred !== null }),
    guest,
  };
}

/** Kampf tab: shown after the first game, not for 14 days after a dismissal. */
export function InstallCard({ gamesPlayed }: { gamesPlayed: number }): ReactElement | null {
  const { method, guest } = useCardData();
  const store = useInstallStore();
  // Time is read once per render; a dismissal sets state, which renders again.
  const [now] = useState(() => Date.now());
  if (method === null || !shouldShowMenuCard(store, gamesPlayed, now)) return null;
  return (
    <InstallCardView
      method={method}
      guest={guest}
      variant="menu"
      onInstall={() => void store.install()}
      onDismiss={() => store.snooze()}
    />
  );
}

/** Profile: always there while the app is not installed (and a way to install exists). */
export function InstallProfileEntry(): ReactElement | null {
  const { method, guest } = useCardData();
  const install = useInstallStore((s) => s.install);
  if (method === null) return null;
  return (
    <InstallCardView
      method={method}
      guest={guest}
      variant="profile"
      onInstall={() => void install()}
      onDismiss={() => undefined}
    />
  );
}
