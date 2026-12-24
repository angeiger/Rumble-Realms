import { ENGINE_VERSION, FREE_RENAMES } from '@rumble-realms/engine';
import { useState, type CSSProperties, type ReactElement } from 'react';
import { playSfx } from '../audio/instance.ts';
import { fromPercent, toPercent, useAudioSettings } from '../audio/settings.ts';
import type { AuthUser, PlayerState } from '../backend/types.ts';
import { chooseLocale, t } from '../i18n/index.ts';
import { useLocale } from '../i18n/useLocale.ts';
import { errorText, type UiErrorCode } from './accountText.ts';
import { EmailForm } from './EmailForm.tsx';
import { InstallProfileEntry } from './InstallCard.tsx';
import { LOCALES } from './LanguageSwitch.tsx';
import { SpeedSettings } from './SpeedSettings.tsx';
import { TutorialCard } from './TutorialCard.tsx';
import { UsernameForm } from './UsernameForm.tsx';
import type { AuthMethods } from './WelcomeScreen.tsx';
import { arenaName } from './TitleScreen.tsx';

/** The player may still use a free rename (SPEC 9.3). */
export function canRename(player: PlayerState): boolean {
  return player.usernameChanges < FREE_RENAMES;
}

export interface ProfileScreenProps {
  player: PlayerState;
  user: AuthUser | null;
  mode: 'supabase' | 'local';
  methods: AuthMethods;
  checkFree: (name: string) => Promise<boolean>;
  /** Saves the new name; resolves to the error to show, or null on success. */
  onRename: (name: string) => Promise<UiErrorCode | null>;
  /** The account actions resolve like `onRename`. */
  onLinkGoogle: () => Promise<UiErrorCode | null>;
  onLinkEmail: (email: string) => Promise<UiErrorCode | null>;
  onSignOut: () => Promise<UiErrorCode | null>;
  /** Plays the practice fight of the tutorial again (D-102). */
  onReplayTutorial?: () => void;
  /** Only for tests. */
  initialRenaming?: boolean;
  initialConfirmSignOut?: boolean;
  initialLinkingEmail?: boolean;
  initialAccountError?: UiErrorCode | null;
}

function Row({ id, label, value }: { id: string; label: string; value: string }): ReactElement {
  return (
    <div className="profile-row">
      <dt>{label}</dt>
      <dd data-testid={id}>{value}</dd>
    </div>
  );
}

interface VolumeRowProps {
  id: 'sfx' | 'music';
  label: string;
  sliderLabel: string;
  on: boolean;
  volume: number;
  onToggle: (on: boolean) => void;
  onVolume: (volume: number) => void;
}

/** Switch and slider of one sound channel. Both work with keyboard and screen reader. */
export function VolumeRow({
  id,
  label,
  sliderLabel,
  on,
  volume,
  onToggle,
  onVolume,
}: VolumeRowProps): ReactElement {
  const percent = toPercent(volume);
  return (
    <div className="sound-row" data-testid={`sound-${id}`}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        className={`sound-switch${on ? ' sound-switch--on' : ''}`}
        data-testid={`${id}-switch`}
        onClick={() => onToggle(!on)}
      >
        <span className="sound-switch__label">{label}</span>
        <span className="sound-switch__state">{on ? t('profile.on') : t('profile.off')}</span>
        <span className="sound-switch__track" aria-hidden="true">
          <span className="sound-switch__knob" />
        </span>
      </button>
      <input
        type="range"
        className="sound-slider"
        min={0}
        max={100}
        step={5}
        value={percent}
        disabled={!on}
        aria-label={sliderLabel}
        aria-valuetext={t('profile.volumeValue', { percent })}
        data-testid={`${id}-volume`}
        style={{ '--fill': `${percent}%` } as CSSProperties}
        onChange={(e) => onVolume(fromPercent(Number(e.currentTarget.value)))}
      />
    </div>
  );
}

/** Sound settings: effects and music, each with a switch and a volume (saved in the browser). */
export function SoundSettings(): ReactElement {
  const s = useAudioSettings();
  return (
    <section className="profile-card" data-testid="sound-section">
      <h2 className="profile-card__title">{t('profile.sound')}</h2>
      <VolumeRow
        id="sfx"
        label={t('profile.sfx')}
        sliderLabel={t('profile.volumeSfx')}
        on={s.sfxOn}
        volume={s.sfxVolume}
        onToggle={(on) => {
          s.setSfxOn(on);
          if (on) playSfx('preview');
        }}
        onVolume={(v) => {
          s.setSfxVolume(v);
          playSfx('preview');
        }}
      />
      <VolumeRow
        id="music"
        label={t('profile.music')}
        sliderLabel={t('profile.volumeMusic')}
        on={s.musicOn}
        volume={s.musicVolume}
        onToggle={s.setMusicOn}
        onVolume={s.setMusicVolume}
      />
      <p className="profile-card__hint">{t('profile.soundHint')}</p>
    </section>
  );
}

/** Version line at the bottom of the profile: engine version and build. */
export function VersionLine(): ReactElement {
  return (
    <footer className="version" data-testid="version">
      {t('title.engineVersion', { version: ENGINE_VERSION })}
      {__BUILD_ID__ ? ` · ${t('title.buildId', { id: __BUILD_ID__ })}` : ''}
    </footer>
  );
}

/** "Profil" tab: name, statistics, language, account and sign-out. */
export function ProfileScreen({
  player,
  user,
  mode,
  methods,
  checkFree,
  onRename,
  onLinkGoogle,
  onLinkEmail,
  onSignOut,
  onReplayTutorial,
  initialRenaming = false,
  initialConfirmSignOut = false,
  initialLinkingEmail = false,
  initialAccountError = null,
}: ProfileScreenProps): ReactElement {
  const locale = useLocale();
  const [renaming, setRenaming] = useState(initialRenaming);
  const [confirmSignOut, setConfirmSignOut] = useState(initialConfirmSignOut);
  const [linkingEmail, setLinkingEmail] = useState(initialLinkingEmail);
  const [accountError, setAccountError] = useState(initialAccountError);
  /** Runs an action of the account section and shows its failure there. */
  const runAccount = async (action: () => Promise<UiErrorCode | null>): Promise<boolean> => {
    setAccountError(null);
    const failure = await action();
    setAccountError(failure);
    return failure === null;
  };
  const isGuest = user?.isGuest ?? false;
  const renameAllowed = canRename(player);
  return (
    <main className="profile-screen" data-testid="profile-screen">
      <h1 className="profile-screen__title">{t('profile.title')}</h1>

      <section className="profile-card">
        <h2 className="profile-card__title">{t('profile.name')}</h2>
        {renaming ? (
          <UsernameForm
            submitLabel={t('username.save')}
            checkFree={checkFree}
            onSubmit={async (name) => {
              const failure = await onRename(name);
              if (failure === null) setRenaming(false);
              return failure;
            }}
            onCancel={() => setRenaming(false)}
          />
        ) : (
          <>
            <div className="profile-name">
              <span className="profile-name__value" data-testid="profile-username">
                {player.username}
              </span>
              {renameAllowed && (
                <button
                  type="button"
                  className="btn btn--small"
                  data-testid="rename-button"
                  onClick={() => setRenaming(true)}
                >
                  {t('profile.rename')}
                </button>
              )}
            </div>
            <p className="profile-card__hint" data-testid="rename-hint">
              {renameAllowed ? t('profile.renameHint') : t('profile.renameLocked')}
            </p>
          </>
        )}
        <dl className="profile-stats">
          <Row id="profile-elo" label={t('profile.elo')} value={String(player.elo)} />
          <Row
            id="profile-arena"
            label={t('profile.highestArena')}
            value={arenaName(player.highestArena)}
          />
          <Row id="profile-games" label={t('profile.games')} value={String(player.gamesPlayed)} />
        </dl>
      </section>

      <section className="profile-card">
        <h2 className="profile-card__title" id="language-label">
          {t('profile.language')}
        </h2>
        <div className="bot-picker__buttons" role="radiogroup" aria-labelledby="language-label">
          {LOCALES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={id === locale}
              className={`bot-picker__btn${id === locale ? ' bot-picker__btn--on' : ''}`}
              data-testid={`lang-${id}`}
              onClick={() => chooseLocale(id)}
            >
              {label()}
            </button>
          ))}
        </div>
      </section>

      <SoundSettings />

      <SpeedSettings />

      {onReplayTutorial !== undefined && <TutorialCard onReplay={onReplayTutorial} />}

      <section className="profile-card" data-testid="account-section">
        <h2 className="profile-card__title">{t('profile.account')}</h2>
        {mode === 'local' ? (
          <p className="profile-card__hint" data-testid="local-note">
            {t('profile.localNote')}
          </p>
        ) : (
          <>
            {isGuest ? (
              <p className="profile-card__hint" data-testid="guest-note">
                {t('profile.guestNote')}
              </p>
            ) : (
              user?.email && (
                <p className="profile-card__hint" data-testid="signed-in-as">
                  {t('profile.signedInAs', { email: user.email })}
                </p>
              )
            )}
            {isGuest && methods.google && (
              <button
                type="button"
                className="btn btn--small profile-card__button"
                data-testid="link-google"
                onClick={() => void runAccount(onLinkGoogle)}
              >
                {t('profile.linkGoogle')}
              </button>
            )}
            {isGuest && methods.email && !linkingEmail && (
              <button
                type="button"
                className="btn btn--small profile-card__button"
                data-testid="link-email"
                onClick={() => setLinkingEmail(true)}
              >
                {t('profile.linkEmail')}
              </button>
            )}
            {isGuest && methods.email && linkingEmail && (
              <EmailForm
                onSubmit={(email) => runAccount(() => onLinkEmail(email))}
                onCancel={() => {
                  setLinkingEmail(false);
                  setAccountError(null);
                }}
              />
            )}
          </>
        )}
        {accountError !== null && (
          <p className="field__error" data-testid="account-error" role="alert">
            {errorText(accountError)}
          </p>
        )}
        {confirmSignOut ? (
          <div className="pending-match__ask" data-testid="sign-out-ask" role="alertdialog">
            <p data-testid="sign-out-text">
              {isGuest ? t('profile.signOutAskGuest') : t('profile.signOutAsk')}
            </p>
            <div className="form-buttons">
              <button
                type="button"
                className="btn btn--small"
                data-testid="sign-out-yes"
                onClick={() => {
                  setConfirmSignOut(false);
                  void runAccount(onSignOut);
                }}
              >
                {t('profile.signOutYes')}
              </button>
              <button
                type="button"
                className="btn btn--small btn--quiet"
                data-testid="sign-out-no"
                onClick={() => setConfirmSignOut(false)}
              >
                {t('profile.signOutNo')}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn--small btn--quiet profile-card__button"
            data-testid="sign-out"
            onClick={() => setConfirmSignOut(true)}
          >
            {t('profile.signOut')}
          </button>
        )}
      </section>

      <InstallProfileEntry />

      <VersionLine />
    </main>
  );
}
