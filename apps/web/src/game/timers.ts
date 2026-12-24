/** Named timers: setting a name again replaces its timer, `clearAll` leaves nothing behind. */
export interface Timers {
  set(name: string, ms: number, run: () => void): void;
  clear(name: string): void;
  clearAll(): void;
}

export function createTimers(): Timers {
  const running = new Map<string, ReturnType<typeof setTimeout>>();
  function clear(name: string): void {
    const timer = running.get(name);
    if (timer === undefined) return;
    clearTimeout(timer);
    running.delete(name);
  }
  return {
    set(name, ms, run) {
      clear(name);
      const timer = setTimeout(
        () => {
          running.delete(name);
          run();
        },
        Math.max(0, ms),
      );
      running.set(name, timer);
    },
    clear,
    clearAll() {
      for (const name of [...running.keys()]) clear(name);
    },
  };
}
