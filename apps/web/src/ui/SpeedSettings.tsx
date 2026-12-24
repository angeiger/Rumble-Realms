import type { ReactElement } from 'react';
import { BATTLE_SPEEDS, useBattleSpeed } from '../game/battleSpeed.ts';
import type { BattleSpeed } from '../game/types.ts';
import { t } from '../i18n/index.ts';

/** The choice of the speed: one button per speed the battle knows. */
export function SpeedChoice({
  speed,
  onChange,
}: {
  speed: BattleSpeed;
  onChange: (speed: BattleSpeed) => void;
}): ReactElement {
  return (
    <section className="profile-card" data-testid="speed-section">
      <h2 className="profile-card__title" id="speed-label">
        {t('profile.speed')}
      </h2>
      <div className="bot-picker__buttons" role="radiogroup" aria-labelledby="speed-label">
        {BATTLE_SPEEDS.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === speed}
            className={`bot-picker__btn${value === speed ? ' bot-picker__btn--on' : ''}`}
            data-testid={`speed-${value}`}
            onClick={() => onChange(value)}
          >
            {t('battle.speedValue', { speed: value })}
          </button>
        ))}
      </div>
      <p className="profile-card__hint">{t('profile.speedHint')}</p>
    </section>
  );
}

/** Battle speed of every new match (saved in the browser); the button in the battle changes it too. */
export function SpeedSettings(): ReactElement {
  const speed = useBattleSpeed((s) => s.speed);
  const setSpeed = useBattleSpeed((s) => s.setSpeed);
  return <SpeedChoice speed={speed} onChange={setSpeed} />;
}
