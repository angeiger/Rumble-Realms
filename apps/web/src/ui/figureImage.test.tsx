import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { portraitUrl } from '../render/artManifest.ts';
import { FigureImage } from './FigureImage.tsx';

// One figure without rendered pictures, whatever the manifest contains by now.
vi.mock('../render/artManifest.ts', async (original) => {
  const real = await original<typeof import('../render/artManifest.ts')>();
  return {
    ...real,
    portraitUrl: (figure: 'golem', team: 'own') =>
      figure === 'golem' ? null : real.portraitUrl(figure, team),
  };
});

describe('FigureImage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the portrait in the colour of the team', () => {
    for (const team of ['own', 'enemy'] as const) {
      const html = renderToString(<FigureImage card="knight" team={team} />);
      expect(html).toContain(`src="${portraitUrl('knight', team) ?? 'none'}"`);
      expect(html).toContain('figure--portrait');
    }
  });

  it('waits with portraits that are not on the screen yet', () => {
    vi.stubGlobal('IntersectionObserver', class {});
    const html = renderToString(<FigureImage card="knight" lazy />);
    expect(html).toContain('figure--waiting');
    expect(html).not.toContain('<img');
  });

  it('keeps a placeholder for a figure without a portrait until it is drawn', () => {
    vi.stubGlobal('IntersectionObserver', class {});
    const html = renderToString(<FigureImage card="golem" lazy />);
    expect(html).toContain('figure--placeholder');
  });
});
