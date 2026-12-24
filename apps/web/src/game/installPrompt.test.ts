import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  detectPlatform,
  installMethod,
  isIos,
  isSnoozed,
  shouldShowMenuCard,
  SNOOZE_KEY,
  SNOOZE_MS,
  startInstallPrompt,
  useInstallStore,
  type BeforeInstallPromptEvent,
  type InstallState,
} from './installPrompt.ts';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const MAC_SAFARI = IPAD_AS_MAC;
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';

describe('platform detection', () => {
  it('recognises iPhone Safari', () => {
    expect(
      detectPlatform({ userAgent: IPHONE_SAFARI, platform: 'iPhone', maxTouchPoints: 5 }),
    ).toBe('ios-safari');
  });
  it('recognises other browsers on iOS and gives them no hint', () => {
    expect(
      detectPlatform({ userAgent: IPHONE_CHROME, platform: 'iPhone', maxTouchPoints: 5 }),
    ).toBe('ios-other');
  });
  it('recognises iPadOS, which reports itself as a Mac, by its touch screen', () => {
    expect(
      detectPlatform({ userAgent: IPAD_AS_MAC, platform: 'MacIntel', maxTouchPoints: 5 }),
    ).toBe('ios-safari');
    expect(isIos({ userAgent: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
  });
  it('treats Android as "other"', () => {
    expect(
      detectPlatform({ userAgent: ANDROID_CHROME, platform: 'Linux armv8l', maxTouchPoints: 5 }),
    ).toBe('other');
  });
});

describe('install method', () => {
  it('uses the browser dialog when the event arrived', () => {
    expect(installMethod({ platform: 'other', installed: false, canPrompt: true })).toBe('prompt');
  });
  it('shows the Safari steps only in iOS Safari', () => {
    expect(installMethod({ platform: 'ios-safari', installed: false, canPrompt: false })).toBe(
      'ios',
    );
    expect(installMethod({ platform: 'ios-other', installed: false, canPrompt: false })).toBeNull();
    expect(installMethod({ platform: 'other', installed: false, canPrompt: false })).toBeNull();
  });
  it('never offers anything when the app is installed', () => {
    expect(installMethod({ platform: 'ios-safari', installed: true, canPrompt: true })).toBeNull();
  });
});

describe('snooze and menu card', () => {
  const base: InstallState = {
    ...useInstallStore.getState(),
    platform: 'ios-safari',
    installed: false,
    deferred: null,
    snoozedUntil: 0,
  };
  it('is quiet for exactly 14 days', () => {
    expect(SNOOZE_MS).toBe(14 * 24 * 3600 * 1000);
    expect(isSnoozed(100, 101)).toBe(true);
    expect(isSnoozed(101, 101)).toBe(false);
  });
  it('waits for the first played game', () => {
    expect(shouldShowMenuCard(base, 0, 1000)).toBe(false);
    expect(shouldShowMenuCard(base, 1, 1000)).toBe(true);
  });
  it('stays hidden while snoozed and returns afterwards', () => {
    const snoozed = { ...base, snoozedUntil: 5000 };
    expect(shouldShowMenuCard(snoozed, 3, 4999)).toBe(false);
    expect(shouldShowMenuCard(snoozed, 3, 5000)).toBe(true);
  });
});

describe('store and events', () => {
  let stop: () => void;
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    stop = startInstallPrompt();
    useInstallStore.setState({ installed: false, deferred: null, snoozedUntil: 0 });
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
  });

  it('keeps the install event, cancels the default and offers it once', async () => {
    const prompt = vi.fn(() => Promise.resolve());
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    }) as BeforeInstallPromptEvent;
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(useInstallStore.getState().deferred).toBe(event);
    expect(await useInstallStore.getState().install()).toBe(true);
    expect(prompt).toHaveBeenCalledOnce();
    expect(useInstallStore.getState().deferred).toBeNull();
    expect(await useInstallStore.getState().install()).toBe(false);
  });

  it('hides the card after "appinstalled"', () => {
    window.dispatchEvent(new Event('appinstalled'));
    expect(useInstallStore.getState().installed).toBe(true);
  });

  it('remembers a dismissal in the browser', () => {
    useInstallStore.getState().snooze(1000);
    expect(useInstallStore.getState().snoozedUntil).toBe(1000 + SNOOZE_MS);
    expect(store.get(SNOOZE_KEY)).toBe(String(1000 + SNOOZE_MS));
  });
});
