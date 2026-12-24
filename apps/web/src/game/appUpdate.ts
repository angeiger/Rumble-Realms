import { create } from 'zustand';
import { onPageReturn } from './pageEvents.ts';

/** Look for a new version at most this often when the app comes back to the foreground. */
export const CHECK_INTERVAL_MS = 30 * 60 * 1000;
/** How long "reload" waits for a new service worker before it reloads anyway. */
export const ACTIVATE_TIMEOUT_MS = 8000;

export interface UpdateState {
  /** A new version is installed and waits for the player's go. */
  ready: boolean;
}

export const useUpdateStore = create<UpdateState>()(() => ({ ready: false }));

/** The part of `ServiceWorkerRegistration` the update flow needs. */
export interface WorkerLike {
  state?: string;
  addEventListener?: (type: 'statechange', run: () => void) => void;
  removeEventListener?: (type: 'statechange', run: () => void) => void;
}

/** After telling the worker to take over, wait at most this long before reloading ourselves. */
export const TAKEOVER_TIMEOUT_MS = 3000;

export interface RegistrationLike {
  update: () => Promise<unknown>;
  waiting: WorkerLike | null | undefined;
  installing: {
    state: string;
    addEventListener: (type: 'statechange', run: () => void) => void;
    removeEventListener: (type: 'statechange', run: () => void) => void;
  } | null;
}

export interface ApplyDeps {
  registration: RegistrationLike | undefined;
  /** Tells the waiting worker to take over; the page reloads once it controls it. */
  activate: () => void | Promise<void>;
  reload: () => void;
  /** Subscribes to `controllerchange`; returns the unsubscribe function. */
  onControllerChange?: (run: () => void) => () => void;
  takeoverTimeoutMs?: number;
  timeoutMs?: number;
  /** Resolves true when `ms` have passed; replaceable for tests. */
  wait?: (ms: number) => Promise<true>;
}

/** What `applyUpdate` ended with (for tests and logging). */
export type ApplyResult = 'activated' | 'reloaded';

/**
 * "Reload" that really brings the new version: ask for a new service worker first, wait for
 * it to be installed, let it take over, then reload. Without a service worker, or when
 * nothing new is found or anything takes too long, it simply reloads.
 */
export async function applyUpdate(deps: ApplyDeps): Promise<ApplyResult> {
  const { registration, activate, timeoutMs = ACTIVATE_TIMEOUT_MS } = deps;
  // Whichever path gets there first reloads; the others stay quiet.
  let reloaded = false;
  const reload = (): void => {
    if (reloaded) return;
    reloaded = true;
    deps.reload();
  };
  const wait =
    deps.wait ?? ((ms: number) => new Promise<true>((r) => setTimeout(() => r(true), ms)));
  if (registration === undefined) {
    reload();
    return 'reloaded';
  }
  const flow = async (): Promise<ApplyResult> => {
    try {
      await registration.update();
    } catch {
      // Offline or the file is unreachable: use what is already installed.
    }
    if (registration.waiting === null || registration.waiting === undefined) {
      const worker = registration.installing;
      if (worker !== null && worker.state !== 'redundant') await installed(worker);
    }
    if (registration.waiting === null || registration.waiting === undefined) {
      reload();
      return 'reloaded';
    }
    const waiting = registration.waiting;
    await activate();
    await takeover(waiting, deps);
    reload();
    return 'activated';
  };
  const winner = await Promise.race([flow(), wait(timeoutMs)]);
  if (winner === true) {
    reload();
    return 'reloaded';
  }
  return winner;
}

/**
 * Resolves when the new worker controls the page: `controllerchange`, the waiting worker
 * reaching "activated", or a short deadline. The plugin's own reload may not fire (first visit
 * without a controller, or the worker activated before the plugin listened), so the caller reloads.
 */
function takeover(
  waiting: WorkerLike | null | undefined,
  deps: Pick<ApplyDeps, 'onControllerChange' | 'wait' | 'takeoverTimeoutMs'>,
): Promise<void> {
  const wait =
    deps.wait ?? ((ms: number) => new Promise<true>((r) => setTimeout(() => r(true), ms)));
  return new Promise((resolve) => {
    const cleanups: (() => void)[] = [];
    const done = (): void => {
      for (const c of cleanups) c();
      resolve();
    };
    const off = deps.onControllerChange?.(done);
    if (off) cleanups.push(off);
    if (waiting?.addEventListener && waiting.removeEventListener) {
      const check = (): void => {
        if (waiting.state === 'activated' || waiting.state === 'redundant') done();
      };
      waiting.addEventListener('statechange', check);
      cleanups.push(() => waiting.removeEventListener?.('statechange', check));
      check();
    }
    void wait(deps.takeoverTimeoutMs ?? TAKEOVER_TIMEOUT_MS).then(done);
  });
}

function installed(worker: NonNullable<RegistrationLike['installing']>): Promise<void> {
  return new Promise((resolve) => {
    const check = (): void => {
      if (
        worker.state === 'installed' ||
        worker.state === 'activated' ||
        worker.state === 'redundant'
      ) {
        worker.removeEventListener('statechange', check);
        resolve();
      }
    };
    worker.addEventListener('statechange', check);
    check();
  });
}

let reloading = false;
/** Reloads at most once, whoever asks first (this flow or the plugin's takeover listener). */
function reloadOnce(): void {
  if (reloading) return;
  reloading = true;
  window.location.reload();
}

let registration: ServiceWorkerRegistration | undefined;
let updateSw: ((reload?: boolean) => Promise<void>) | undefined;
let lastCheck = 0;

/** Look for a new version unless one was looked for recently. */
export async function checkForUpdate(now = Date.now(), force = false): Promise<void> {
  if (registration === undefined || useUpdateStore.getState().ready) return;
  if (!force && now - lastCheck < CHECK_INTERVAL_MS) return;
  lastCheck = now;
  try {
    await registration.update();
  } catch {
    // Offline: try again at the next return.
  }
}

/** The player pressed "reload": bring the new version, with a safe fallback to a plain reload. */
export function reloadForUpdate(): Promise<ApplyResult> {
  return applyUpdate({
    registration,
    activate: () => updateSw?.(true),
    reload: reloadOnce,
    onControllerChange: (run) => {
      navigator.serviceWorker.addEventListener('controllerchange', run);
      return () => navigator.serviceWorker.removeEventListener('controllerchange', run);
    },
  });
}

/**
 * Registers the service worker. A new version is never activated by itself (that could end a
 * running match with a reload): it waits until the player asks for it.
 */
export async function startAppUpdates(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const { registerSW } = await import('virtual:pwa-register');
  updateSw = registerSW({
    immediate: true,
    onNeedReload: reloadOnce,
    onNeedRefresh: () => useUpdateStore.setState({ ready: true }),
    onRegisteredSW: (_url, r) => {
      registration = r;
      lastCheck = Date.now();
    },
  });
  onPageReturn(() => void checkForUpdate());
}
