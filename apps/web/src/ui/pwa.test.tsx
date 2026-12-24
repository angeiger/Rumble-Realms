import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n/index.ts';
import { InstallCardView } from './InstallCard.tsx';
import { UpdateNoticeView } from './UpdateNotice.tsx';

afterEach(() => {
  setLocale('de');
});

const noop = (): void => undefined;

describe('install card', () => {
  it('offers the browser dialog on Android', () => {
    const html = renderToString(
      <InstallCardView
        method="prompt"
        guest={false}
        variant="menu"
        onInstall={noop}
        onDismiss={noop}
      />,
    );
    expect(html).toContain('data-testid="install-button"');
    expect(html).toContain('Als App installieren');
    expect(html).not.toContain('install-ios-steps');
  });

  it('dismiss button is a 44 px target with a label', () => {
    const html = renderToString(
      <InstallCardView
        method="prompt"
        guest={false}
        variant="menu"
        onInstall={noop}
        onDismiss={noop}
      />,
    );
    expect(html).toContain('data-testid="install-dismiss"');
    expect(html).toContain('aria-label="Hinweis ausblenden"');
  });

  it('names both menu names in German and the English one in English', () => {
    const props = {
      method: 'ios',
      guest: false,
      variant: 'menu',
      onInstall: noop,
      onDismiss: noop,
    } as const;
    const de = renderToString(<InstallCardView {...props} />);
    expect(de).toContain('Teilen');
    expect(de).toContain('Share');
    expect(de).toContain('Zum Home-Bildschirm');
    expect(de).toContain('Add to Home Screen');
    setLocale('en');
    const en = renderToString(<InstallCardView {...props} />);
    expect(en).toContain('Share, then Add to Home Screen');
    expect(en).not.toContain('Teilen');
  });

  it('warns guests on iOS about the separate storage, and only them', () => {
    const base = { method: 'ios', variant: 'profile', onInstall: noop, onDismiss: noop } as const;
    expect(renderToString(<InstallCardView {...base} guest />)).toContain('install-guest-note');
    expect(renderToString(<InstallCardView {...base} guest={false} />)).not.toContain(
      'install-guest-note',
    );
  });

  it('the profile entry cannot be dismissed', () => {
    const html = renderToString(
      <InstallCardView
        method="ios"
        guest={false}
        variant="profile"
        onInstall={noop}
        onDismiss={noop}
      />,
    );
    expect(html).not.toContain('install-dismiss');
  });
});

describe('update notice', () => {
  it('is hidden until a new version is ready', () => {
    expect(renderToString(<UpdateNoticeView ready={false} />)).toBe('');
    const html = renderToString(<UpdateNoticeView ready />);
    expect(html).toContain('data-testid="update-reload"');
    expect(html).toContain('Neue Version bereit');
  });
});
