import { describe, expect, it, vi } from 'vitest';
import { applyUpdate, type RegistrationLike } from './appUpdate.ts';

type Worker = NonNullable<RegistrationLike['installing']>;

function fakeWorker(): { worker: Worker; setState: (s: string) => void } {
  const listeners = new Set<() => void>();
  const worker = {
    state: 'installing',
    addEventListener: (_t: 'statechange', run: () => void) => void listeners.add(run),
    removeEventListener: (_t: 'statechange', run: () => void) => void listeners.delete(run),
  };
  return {
    worker,
    setState: (s) => {
      worker.state = s;
      for (const run of [...listeners]) run();
    },
  };
}

const takenOver = (run: () => void): (() => void) => {
  run();
  return () => undefined;
};

const never = (): Promise<true> => new Promise(() => undefined);

describe('applyUpdate ("reload" with a new version)', () => {
  it('reloads at once without a service worker', async () => {
    const reload = vi.fn();
    const activate = vi.fn();
    expect(await applyUpdate({ registration: undefined, activate, reload })).toBe('reloaded');
    expect(reload).toHaveBeenCalledOnce();
    expect(activate).not.toHaveBeenCalled();
  });

  it('reloads when there is nothing new', async () => {
    const reload = vi.fn();
    const registration: RegistrationLike = {
      update: vi.fn(() => Promise.resolve()),
      waiting: null,
      installing: null,
    };
    expect(await applyUpdate({ registration, activate: vi.fn(), reload, wait: never })).toBe(
      'reloaded',
    );
    expect(registration.update).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('activates a waiting worker and reloads once it has taken over', async () => {
    const reload = vi.fn();
    const activate = vi.fn();
    const registration: RegistrationLike = {
      update: () => Promise.resolve(),
      waiting: {},
      installing: null,
    };
    expect(
      await applyUpdate({
        registration,
        activate,
        reload,
        wait: never,
        onControllerChange: takenOver,
      }),
    ).toBe('activated');
    expect(activate).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('waits for a worker that is still installing, then activates it', async () => {
    const { worker, setState } = fakeWorker();
    const registration: RegistrationLike = {
      update: () => Promise.resolve(),
      waiting: null,
      installing: worker,
    };
    const activate = vi.fn();
    const reload = vi.fn();
    const done = applyUpdate({
      registration,
      activate,
      reload,
      wait: never,
      onControllerChange: takenOver,
    });
    await Promise.resolve();
    expect(activate).not.toHaveBeenCalled();
    registration.waiting = {};
    setState('installed');
    expect(await done).toBe('activated');
  });

  it('reloads anyway when the new worker takes too long', async () => {
    const { worker } = fakeWorker();
    const registration: RegistrationLike = {
      update: () => Promise.resolve(),
      waiting: null,
      installing: worker,
    };
    const reload = vi.fn();
    const result = await applyUpdate({
      registration,
      activate: vi.fn(),
      reload,
      wait: () => Promise.resolve(true),
    });
    expect(result).toBe('reloaded');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('survives a failing update check (offline)', async () => {
    const reload = vi.fn();
    const registration: RegistrationLike = {
      update: () => Promise.reject(new Error('offline')),
      waiting: null,
      installing: null,
    };
    expect(await applyUpdate({ registration, activate: vi.fn(), reload, wait: never })).toBe(
      'reloaded',
    );
  });

  describe('after the worker was told to take over', () => {
    const waitingReg = (waiting: object): RegistrationLike => ({
      update: () => Promise.resolve(),
      waiting,
      installing: null,
    });
    // Resolves the takeover deadline only when the test says so.
    const manualWait = (): { wait: () => Promise<true>; fire: () => void } => {
      let fire = (): void => undefined;
      const p = new Promise<true>((r) => (fire = () => r(true)));
      let first = true;
      // The first call is the overall limit (never), the second the takeover deadline.
      return {
        wait: () => (first ? ((first = false), new Promise<true>(() => undefined)) : p),
        fire: () => fire(),
      };
    };

    it('normal case: controllerchange leads to exactly one reload', async () => {
      const reload = vi.fn();
      let change = (): void => undefined;
      const { wait } = manualWait();
      const done = applyUpdate({
        registration: waitingReg({}),
        activate: vi.fn(),
        reload,
        wait,
        onControllerChange: (run) => {
          change = run;
          return () => undefined;
        },
      });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      change();
      change();
      expect(await done).toBe('activated');
      expect(reload).toHaveBeenCalledOnce();
    });

    it('case a: no controllerchange ever (first visit) still reloads after the deadline', async () => {
      const reload = vi.fn();
      const { wait, fire } = manualWait();
      const done = applyUpdate({ registration: waitingReg({}), activate: vi.fn(), reload, wait });
      for (let i = 0; i < 5; i++) await Promise.resolve();
      expect(reload).not.toHaveBeenCalled();
      fire();
      await done;
      expect(reload).toHaveBeenCalledOnce();
    });

    it('case b: the worker was already activated before we looked', async () => {
      const reload = vi.fn();
      const worker = {
        state: 'activated',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      };
      const { wait } = manualWait();
      expect(
        await applyUpdate({ registration: waitingReg(worker), activate: vi.fn(), reload, wait }),
      ).toBe('activated');
      expect(reload).toHaveBeenCalledOnce();
    });

    it('a worker that turns "activated" later also ends the wait', async () => {
      const reload = vi.fn();
      const { worker, setState } = fakeWorker();
      worker.state = 'installed';
      const { wait } = manualWait();
      const done = applyUpdate({
        registration: waitingReg(worker),
        activate: vi.fn(),
        reload,
        wait,
      });
      for (let i = 0; i < 5; i++) await Promise.resolve();
      setState('activated');
      await done;
      expect(reload).toHaveBeenCalledOnce();
    });

    it('the overall limit during installing reloads once, even if the flow finishes later', async () => {
      const { worker, setState } = fakeWorker();
      const registration: RegistrationLike = {
        update: () => Promise.resolve(),
        waiting: null,
        installing: worker,
      };
      const reload = vi.fn();
      const result = await applyUpdate({
        registration,
        activate: vi.fn(),
        reload,
        wait: () => Promise.resolve(true),
      });
      expect(result).toBe('reloaded');
      registration.waiting = {};
      setState('installed');
      await Promise.resolve();
      expect(reload).toHaveBeenCalledOnce();
    });
  });
});
