import type { ReactElement } from 'react';
import { chooseLocale, t, type Locale } from '../i18n/index.ts';
import { useLocale } from '../i18n/useLocale.ts';

export const LOCALES: readonly { id: Locale; label: () => string }[] = [
  { id: 'de', label: () => t('profile.langDe') },
  { id: 'en', label: () => t('profile.langEn') },
];

/** Small language choice for the welcome screen; the profile has the big one. */
export function LanguageSwitch(): ReactElement {
  const locale = useLocale();
  return (
    <div className="lang-switch" role="group" aria-label={t('profile.language')}>
      {LOCALES.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          lang={id}
          aria-pressed={id === locale}
          className={`lang-switch__btn${id === locale ? ' lang-switch__btn--on' : ''}`}
          data-testid={`welcome-lang-${id}`}
          onClick={() => chooseLocale(id)}
        >
          {label()}
        </button>
      ))}
    </div>
  );
}
