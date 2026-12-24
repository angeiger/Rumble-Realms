import type { ReactElement } from 'react';
import { t } from '../i18n/index.ts';
import { DrumIcon } from './icons.tsx';

/** Small drum symbol with the number of war drums a player has played in this round. Renders nothing for 0. */
export function DrumBadge({
  count,
  name,
  testId,
}: {
  count: number;
  name: string;
  testId: string;
}): ReactElement | null {
  if (count <= 0) return null;
  return (
    <span
      className="drum-badge"
      role="img"
      data-testid={testId}
      data-count={count}
      aria-label={t('battle.drumsCount', { name, count })}
    >
      <DrumIcon size={16} />
      <span className="drum-badge__count" aria-hidden="true">{`×${count}`}</span>
    </span>
  );
}
