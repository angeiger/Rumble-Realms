import type { ReactElement } from 'react';
import { t } from '../i18n/index.ts';

/** Section of the profile that starts the practice fight again. */
export function TutorialCard({ onReplay }: { onReplay: () => void }): ReactElement {
  return (
    <section className="profile-card" data-testid="tutorial-section">
      <h2 className="profile-card__title">{t('tutorial.replayTitle')}</h2>
      <p className="profile-card__hint">{t('tutorial.replayText')}</p>
      <button
        type="button"
        className="btn btn--small profile-card__button"
        data-testid="tutorial-replay"
        onClick={onReplay}
      >
        {t('tutorial.replay')}
      </button>
    </section>
  );
}
