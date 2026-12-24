/** Whether the player can see the app, and when it comes back (no browser: always visible). */

export function isPageVisible(): boolean {
  return globalThis.document?.visibilityState !== 'hidden';
}

/** Calls `run` when the app returns from the background or the network is back. */
export function onPageReturn(run: () => void): () => void {
  const doc = globalThis.document as Document | undefined;
  const win = globalThis.window as Window | undefined;
  const onVisible = (): void => {
    if (isPageVisible()) run();
  };
  doc?.addEventListener?.('visibilitychange', onVisible);
  win?.addEventListener?.('online', run);
  return () => {
    doc?.removeEventListener?.('visibilitychange', onVisible);
    win?.removeEventListener?.('online', run);
  };
}
