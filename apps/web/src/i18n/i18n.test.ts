import { afterEach, describe, expect, it, vi } from 'vitest';
import de from './de.json';
import en from './en.json';
import { t } from './index.ts';

describe('i18n catalogs', () => {
  it('de.json and en.json have exactly the same keys', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
  });

  it('has no empty values', () => {
    for (const catalog of [de, en]) {
      for (const [key, value] of Object.entries(catalog)) {
        expect(value.trim(), key).not.toBe('');
      }
    }
  });
});

describe('t()', () => {
  it('replaces placeholders', () => {
    expect(t('title.engineVersion', { version: 7 })).toBe('Engine v7');
  });

  it('returns the plain text without params', () => {
    expect(t('app.title')).toBe('Rumble Realms');
  });
});

describe('language at the start', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  /** Loads the module anew, as at the start of the app. */
  async function start(languages: string[], stored: string | null) {
    const saved = new Map(stored === null ? [] : [['rr.locale', stored]]);
    const root = { lang: '' };
    vi.stubGlobal('navigator', { languages, language: languages[0] });
    vi.stubGlobal('document', { documentElement: root });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    });
    vi.resetModules();
    return { i18n: await import('./index.ts'), root, saved };
  }

  it.each([
    [['de-DE', 'en'], 'de'],
    [['de'], 'de'],
    [['DE-at'], 'de'],
    [['en-US', 'de'], 'en'],
    [['fr-FR'], 'en'],
    [['den-CA'], 'en'],
    [[], 'en'],
  ])('browser %j gives %s, also in <html lang>', async (languages, expected) => {
    const { i18n, root, saved } = await start(languages, null);
    expect(i18n.getLocale()).toBe(expected);
    expect(root.lang).toBe(expected);
    expect(saved.size).toBe(0); // only a real choice is stored
  });

  it('a stored choice goes before the browser, anything else stored does not count', async () => {
    expect((await start(['de-DE'], 'en')).i18n.getLocale()).toBe('en');
    expect((await start(['en-US'], 'de')).i18n.getLocale()).toBe('de');
    expect((await start(['de-DE'], 'xx')).i18n.getLocale()).toBe('de');
  });

  it('a choice is stored and changes <html lang>', async () => {
    const { i18n, root, saved } = await start(['en-US'], null);
    i18n.chooseLocale('de');
    expect(root.lang).toBe('de');
    expect(saved.get('rr.locale')).toBe('de');
  });

  it('blocked storage falls back to the browser', async () => {
    await start(['de-DE'], null);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });
    vi.resetModules();
    expect((await import('./index.ts')).getLocale()).toBe('de');
  });
});
