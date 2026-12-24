import { useState, type ReactElement } from 'react';
import { t } from '../i18n/index.ts';
import { errorText, type UiErrorCode } from './accountText.ts';
import { UsernameForm, type UsernameFormProps } from './UsernameForm.tsx';

export interface UsernameScreenProps extends Omit<UsernameFormProps, 'submitLabel' | 'onCancel'> {
  /**
   * Back to the sign-in. Ends the session without asking: an account without a name has nothing to
   * lose. Resolves to the error to show, or null on success.
   */
  onBack: () => Promise<UiErrorCode | null>;
}

/** Onboarding step "choose a username" (SPEC 9.3). */
export function UsernameScreen({ onBack, ...form }: UsernameScreenProps): ReactElement {
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<UiErrorCode | null>(null);
  const back = async (): Promise<void> => {
    setLeaving(true);
    setError(null);
    setError(await onBack());
    setLeaving(false);
  };
  return (
    <main className="onboard-screen" data-testid="username-screen">
      <h1 className="onboard-screen__title">{t('username.title')}</h1>
      <p className="onboard-screen__intro">{t('username.intro')}</p>
      <UsernameForm {...form} submitLabel={t('username.next')} />
      {error !== null && (
        <p className="field__error" data-testid="username-back-error" role="alert">
          {errorText(error)}
        </p>
      )}
      <button
        type="button"
        className="text-link"
        data-testid="username-back"
        disabled={leaving}
        onClick={() => void back()}
      >
        {t('username.back')}
      </button>
    </main>
  );
}
