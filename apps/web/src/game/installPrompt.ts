import { useEffect } from 'react';
import { create } from 'zustand';
import { safeStorage } from './safeStorage.ts';

/** The card is dismissed for this long (SPEC 15, "Installationshinweis"). */
export const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
export const SNOOZE_KEY = 'rr.install.snoozedUntil';

/** Chrome's install event (not part of lib.dom). */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * How the player can install the app from here:
 * - `ios-safari`: no event, the player uses Share, Add to Home Screen;
 * - `ios-other`: a browser on iOS where we cannot say reliably how it works, so no hint;
 * - `other`: the browser decides; a hint exists only once `beforeinstallprompt` arrived.
 */
export type Platform = 'ios-safari' | 'ios-other' | 'other';

export interface EnvInfo {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
}

/** Browsers on iOS that are not Safari (or only embed a web view), by their user-agent token. */
const IOS_OTHER_BROWSER =
  /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|YaBrowser|FBAN|FBAV|Instagram|Line\/|MicroMessenger/i;

/** iPhone, iPod and iPad; iPadOS reports "MacIntel" and is told apart by its touch screen. */
export function isIos(env: EnvInfo): boolean {
  if (/iPhone|iPad|iPod/.test(env.userAgent)) return true;
  return env.platform === 'MacIntel' && env.maxTouchPoints > 1;
}

export function detectPlatform(env: EnvInfo): Platform {
  if (!isIos(env)) return 'other';
  if (IOS_OTHER_BROWSER.test(env.userAgent) || !/Safari\//.test(env.userAgent)) return 'ios-other';
  return 'ios-safari';
}

function currentEnv(): EnvInfo {
  const nav = globalThis.navigator as Navigator | undefined;
  return {
    userAgent: nav?.userAgent ?? '',
    platform: nav?.platform ?? '',
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
  };
}

/** The app runs installed: standalone window (all browsers) or the iOS flag. */
export function isStandalone(): boolean {
  const nav = globalThis.navigator as (Navigator & { standalone?: boolean }) | undefined;
  if (nav?.standalone === true) return true;
  try {
    return globalThis.matchMedia?.('(display-mode: standalone)').matches === true;
  } catch {
    return false;
  }
}

export function isSnoozed(now: number, until: number): boolean {
  return now < until;
}

function readSnooze(): number {
  const n = Number(safeStorage.getItem(SNOOZE_KEY));
  return Number.isFinite(n) ? n : 0;
}

export interface InstallInput {
  platform: Platform;
  installed: boolean;
  /** `beforeinstallprompt` arrived and was not used yet. */
  canPrompt: boolean;
}

/** How to install, or null if there is nothing correct to offer. */
export function installMethod(input: InstallInput): 'prompt' | 'ios' | null {
  if (input.installed) return null;
  if (input.canPrompt) return 'prompt';
  if (input.platform === 'ios-safari') return 'ios';
  return null;
}

export interface InstallState {
  platform: Platform;
  installed: boolean;
  deferred: BeforeInstallPromptEvent | null;
  snoozedUntil: number;
  /** Hide the card for 14 days. */
  snooze: (now?: number) => void;
  /** Opens the browser's install dialog; false if there is none. */
  install: () => Promise<boolean>;
}

export const useInstallStore = create<InstallState>()((set, get) => ({
  platform: detectPlatform(currentEnv()),
  installed: isStandalone(),
  deferred: null,
  snoozedUntil: readSnooze(),
  snooze: (now = Date.now()) => {
    const until = now + SNOOZE_MS;
    safeStorage.setItem(SNOOZE_KEY, String(until));
    set({ snoozedUntil: until });
  },
  install: async () => {
    const event = get().deferred;
    if (event === null) return false;
    // The event can be used only once; a declined dialog fires a new event later.
    set({ deferred: null });
    try {
      await event.prompt();
      const choice = await event.userChoice;
      return choice.outcome === 'accepted';
    } catch {
      return false;
    }
  },
}));

/** The menu card: only for players who have played, not installed, not snoozed. */
export function shouldShowMenuCard(state: InstallState, gamesPlayed: number, now: number): boolean {
  if (gamesPlayed <= 0) return false;
  if (isSnoozed(now, state.snoozedUntil)) return false;
  return installMethod({ ...state, canPrompt: state.deferred !== null }) !== null;
}

let started = false;

/**
 * Catches `beforeinstallprompt` (Chrome fires it early, before the first render) and
 * `appinstalled`. Call once, before React renders. Returns the cleanup.
 */
export function startInstallPrompt(): () => void {
  const win = globalThis.window as Window | undefined;
  if (win === undefined || started) return () => undefined;
  started = true;
  const onBefore = (e: Event): void => {
    e.preventDefault();
    useInstallStore.setState({ deferred: e as BeforeInstallPromptEvent });
  };
  const onInstalled = (): void => useInstallStore.setState({ installed: true, deferred: null });
  win.addEventListener('beforeinstallprompt', onBefore);
  win.addEventListener('appinstalled', onInstalled);
  return () => {
    win.removeEventListener('beforeinstallprompt', onBefore);
    win.removeEventListener('appinstalled', onInstalled);
    started = false;
  };
}

/** Re-reads "installed" when the display mode changes (rare, but cheap). */
export function useStandaloneWatch(): void {
  useEffect(() => {
    const mq = globalThis.matchMedia?.('(display-mode: standalone)');
    if (!mq) return;
    const on = (): void => useInstallStore.setState({ installed: isStandalone() });
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
}
