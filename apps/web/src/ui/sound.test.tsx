import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS, useAudioSettings } from '../audio/settings.ts';
import { setLocale } from '../i18n/index.ts';
import de from '../i18n/de.json';
import en from '../i18n/en.json';
import { SoundSettings, VolumeRow } from './ProfileScreen.tsx';
import { find } from './testTree.ts';

beforeEach(() => useAudioSettings.setState({ ...DEFAULT_AUDIO_SETTINGS }));
afterEach(() => setLocale('de'));

describe('sound settings', () => {
  it('shows a switch and a slider for effects and for music', () => {
    const html = renderToString(<SoundSettings />);
    expect(html).toContain('data-testid="sfx-switch"');
    expect(html).toContain('data-testid="music-switch"');
    expect(html).toContain('data-testid="sfx-volume"');
    expect(html).toContain('data-testid="music-volume"');
    expect(html).toContain('Effekte');
    expect(html).toContain('Musik');
  });

  it('is usable with a screen reader: switch role, state, names and value text', () => {
    const html = renderToString(<SoundSettings />);
    expect(html).toMatch(/role="switch"[^>]*aria-checked="true"/);
    expect(html).toContain('aria-label="Lautstärke der Effekte"');
    expect(html).toContain('aria-label="Lautstärke der Musik"');
    expect(html).toContain('aria-valuetext="80 Prozent"');
    expect(html).toContain('aria-valuetext="50 Prozent"');
    expect(html).toContain('type="range"');
    setLocale('en');
    expect(renderToString(<SoundSettings />)).toContain('aria-valuetext="80 percent"');
  });

  it('shows a switched off channel as off and disables its slider', () => {
    const off = renderToString(
      <VolumeRow
        id="sfx"
        label="a"
        sliderLabel="b"
        on={false}
        volume={0.5}
        onToggle={() => undefined}
        onVolume={() => undefined}
      />,
    );
    expect(off).toContain('aria-checked="false"');
    expect(off).toContain('Aus');
    expect(off).toContain('disabled=""');
  });

  it('switch and slider change the stored settings', () => {
    const calls: unknown[] = [];
    const row = (
      <VolumeRow
        id="music"
        label="a"
        sliderLabel="b"
        on
        volume={0.5}
        onToggle={(on) => calls.push(['toggle', on])}
        onVolume={(v) => calls.push(['volume', v])}
      />
    );
    const toggle = find(row, 'music-switch');
    const slider = find(row, 'music-volume');
    (toggle?.props['onClick'] as () => void)();
    (slider?.props['onChange'] as (e: unknown) => void)({ currentTarget: { value: '35' } });
    expect(calls).toEqual([
      ['toggle', false],
      ['volume', 0.35],
    ]);
  });

  it('has texts in both languages', () => {
    for (const key of [
      'profile.sound',
      'profile.sfx',
      'profile.music',
      'profile.on',
      'profile.off',
      'profile.volumeSfx',
      'profile.volumeMusic',
      'profile.volumeValue',
      'profile.soundHint',
    ] as const) {
      expect(de[key], key).toBeTruthy();
      expect(en[key], key).toBeTruthy();
    }
  });
});
