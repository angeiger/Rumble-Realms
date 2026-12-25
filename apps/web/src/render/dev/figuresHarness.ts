/**
 * Harness /?harness=figures: all figures in both team colours, large and in game size, front and
 * back, on the ground colours of all arenas.
 */
import { FIGURE_IDS, type Team } from '../figures.ts';
import { CLIP_IDLE, VIEW_BACK, VIEW_FRONT, portraitUrl } from '../artManifest.ts';
import { ARENA_THEMES } from '../arenaThemes.ts';
import { UnitViews } from '../unitViews.ts';
import { clipCanvas, drawClip, loadClipSheet, type ClipSheet } from './clipsHarness.ts';

const TEAMS: Team[] = ['own', 'enemy'];
/** Cell of the field on a phone that is 412 pixels wide. */
const PHONE_CELL = 32.7;
const WIDTH = 900;

/** Rendered figures: portrait, front and back in the size of the sheet, and in game size. */
async function mountRendered(root: HTMLElement): Promise<void> {
  const row = (parent: HTMLElement, background: string): HTMLElement => {
    const el = document.createElement('div');
    el.style.cssText = `display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px;padding:6px;background:${background};`;
    parent.appendChild(el);
    return el;
  };
  const sheets: ClipSheet[] = [];
  for (const id of FIGURE_IDS) {
    for (const team of TEAMS) {
      const sheet = await loadClipSheet(id, team);
      if (sheet !== null) sheets.push(sheet);
    }
  }
  const big = row(root, '#4b5563');
  for (const s of sheets) {
    const img = new Image();
    img.src = portraitUrl(s.figure, s.team) ?? '';
    img.title = `${s.figure} (${s.team})`;
    img.style.cssText = 'width:150px;height:150px;';
    big.appendChild(img);
    for (const view of [VIEW_FRONT, VIEW_BACK] as const) {
      const canvas = clipCanvas(big, 1.3);
      drawClip(canvas, s, CLIP_IDLE, view, 0);
    }
  }
  for (const theme of ARENA_THEMES) {
    const ground = `#${theme.own[0].toString(16).padStart(6, '0')}`;
    const small = row(root, ground);
    for (const s of sheets) {
      for (const view of [VIEW_FRONT, VIEW_BACK] as const) {
        drawClip(
          clipCanvas(small, UnitViews.pixelsPerSheetPixel(PHONE_CELL)),
          s,
          CLIP_IDLE,
          view,
          0,
        );
      }
    }
  }
}

export async function mountFiguresHarness(page: HTMLElement): Promise<void> {
  const root = document.createElement('div');
  root.style.width = `${WIDTH}px`;
  document.body.style.overflow = 'auto';
  page.append(root);
  await mountRendered(root);
}
