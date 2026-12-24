import type { ReactElement } from 'react';
import { tn } from '../i18n/plural.ts';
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
      aria-label={tn('battle.drumsCount', count, { name })}
    >
      <DrumIcon size={16} />
      <span className="drum-badge__count" aria-hidden="true">{`×${count}`}</span>
    </span>
  );
}
