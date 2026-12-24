/** Development-only pages for looking at parts of the renderer in isolation. */
export function mountHarness(root: HTMLElement, name: string): void {
  switch (name) {
    case 'figures':
      void import('./figuresHarness.ts').then((m) => m.mountFiguresHarness(root));
      return;
    case 'clips':
      void import('./clipsHarness.ts').then((m) => m.mountClipsHarness(root));
      return;
    case 'canvas':
      void import('./canvasHarness.tsx').then((m) => m.mountCanvasHarness(root));
      return;
    case 'fx':
      void import('./fxHarness.tsx').then((m) => m.mountFxHarness(root));
      return;
    case 'perf':
      void import('./perfHarness.ts').then((m) => m.mountPerfHarness(root));
      return;
    case 'cards':
      void import('./cardsHarness.tsx').then((m) => m.mountCardsHarness(root));
      return;
    default:
      root.textContent = `Unknown harness: ${name}`;
  }
}
