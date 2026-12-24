import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { useBattleSpeed } from '../game/battleSpeed.ts';
import de from '../i18n/de.json';
import en from '../i18n/en.json';
import { SpeedChoice, SpeedSettings } from './SpeedSettings.tsx';
import { click } from './testTree.ts';

beforeEach(() => useBattleSpeed.setState({ speed: 1 }));

describe('battle speed in the settings', () => {
  it('offers every speed of the battle button and marks the chosen one', () => {
    const html = renderToString(<SpeedSettings />);
    expect(html).toContain('Kampfgeschwindigkeit');
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/aria-checked="true"[^>]*data-testid="speed-1"/);
    expect(html).toMatch(/aria-checked="false"[^>]*data-testid="speed-2"/);
    const fast = renderToString(<SpeedChoice speed={2} onChange={() => undefined} />);
    expect(fast).toMatch(/aria-checked="true"[^>]*data-testid="speed-2"/);
    expect(fast).toMatch(/aria-checked="false"[^>]*data-testid="speed-1"/);
  });

  it('a tap hands the speed on, and the store keeps it', () => {
    const chosen: number[] = [];
    click(<SpeedChoice speed={1} onChange={(s) => chosen.push(s)} />, 'speed-2');
    expect(chosen).toEqual([2]);
    useBattleSpeed.getState().setSpeed(2);
    expect(useBattleSpeed.getState().speed).toBe(2);
  });

  it('has texts in both languages', () => {
    for (const key of ['profile.speed', 'profile.speedHint'] as const) {
      expect(de[key], key).toBeTruthy();
      expect(en[key], key).toBeTruthy();
    }
  });
});
