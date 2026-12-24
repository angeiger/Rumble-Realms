/**
 * Harness /?harness=figures: all figures in both team colours, large and in game size. First the
 * rendered ones (front and back, on the ground colours of all arenas), then the old drawings.
 */
import { Application, Container, Graphics } from 'pixi.js';
import { drawFigure, drawTeamRing, FIGURE_IDS, type FigureId, type Team } from '../figures.ts';
import { CLIP_IDLE, VIEW_BACK, VIEW_FRONT, portraitUrl } from '../artManifest.ts';
import { ARENA_THEMES } from '../arenaThemes.ts';
import { UnitViews } from '../unitViews.ts';
import { clipCanvas, drawClip, loadClipSheet, type ClipSheet } from './clipsHarness.ts';
import { PALETTE } from '../palette.ts';

const TEAMS: Team[] = ['own', 'enemy'];
/** Cell of the field on a phone that is 412 pixels wide. */
const PHONE_CELL = 32.7;
const WIDTH = 900;

const BIG_SCALE = 1.5;
const BIG_COLS = 5;
const BIG_CELL_W = 170;
const BIG_CELL_H = 190;
/** Design units to pixels so that a ~80-unit figure is ~36 px high. */
const SMALL_SCALE = 0.45;
const SMALL_COLS = 10;
const SMALL_CELL_W = 86;
const SMALL_CELL_H = 72;

function label(
  root: HTMLElement,
  text: string,
  x: number,
  y: number,
  width: number,
  size = 12,
): void {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${width}px;text-align:center;font:600 ${size}px system-ui,sans-serif;color:#fff6d6;pointer-events:none;`;
  root.appendChild(el);
}

function placeFigure(
  stage: Container,
  card: FigureId,
  team: Team,
  x: number,
  y: number,
  scale: number,
): void {
  const holder = new Container();
  holder.position.set(x, y);
  holder.scale.set(scale);
  const ring = new Graphics();
  drawTeamRing(ring, team);
  const fig = new Graphics();
  drawFigure(fig, card, team);
  holder.addChild(ring, fig);
  stage.addChild(holder);
}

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
  const rendered = document.createElement('div');
  const root = document.createElement('div');
  rendered.style.width = `${WIDTH}px`;
  page.append(rendered, root);
  await mountRendered(rendered);
  const ids = FIGURE_IDS;
  const bigRows = Math.ceil(ids.length / BIG_COLS);
  const smallRows = Math.ceil(ids.length / SMALL_COLS);
  const height =
    24 +
    TEAMS.length * (bigRows * BIG_CELL_H + 10) +
    24 +
    TEAMS.length * smallRows * SMALL_CELL_H +
    40;
  root.style.cssText = `position:relative;width:${WIDTH}px;height:${height}px;overflow:hidden;`;
  document.body.style.overflow = 'auto';
  const app = new Application();
  await app.init({ width: WIDTH, height, background: PALETTE.grayDark, antialias: true });
  root.appendChild(app.canvas);

  const offX = (WIDTH - BIG_COLS * BIG_CELL_W) / 2;
  let y = 10;
  label(root, 'Large (scale 1.5, with ring)', 0, y, WIDTH);
  y += 24;
  for (const team of TEAMS) {
    ids.forEach((card, i) => {
      const cx = offX + (i % BIG_COLS) * BIG_CELL_W + BIG_CELL_W / 2;
      const cy = y + Math.floor(i / BIG_COLS) * BIG_CELL_H;
      placeFigure(app.stage, card, team, cx, cy + 150, BIG_SCALE);
      label(root, `${card} (${team})`, cx - BIG_CELL_W / 2, cy + 172, BIG_CELL_W);
    });
    y += bigRows * BIG_CELL_H + 10;
  }

  label(root, `Game size (scale ${SMALL_SCALE}) on field`, 0, y, WIDTH);
  y += 24;
  const fieldH = TEAMS.length * smallRows * SMALL_CELL_H + 10;
  const smallOffX = (WIDTH - SMALL_COLS * SMALL_CELL_W) / 2;
  const field = new Graphics();
  field.rect(0, y, WIDTH, fieldH).fill(PALETTE.fieldGreen);
  for (let c = 0; c < SMALL_COLS; c += 2) {
    field.rect(smallOffX + c * SMALL_CELL_W, y, SMALL_CELL_W, fieldH).fill(PALETTE.fieldGreenDark);
  }
  app.stage.addChild(field);
  let row = 0;
  for (const team of TEAMS) {
    for (let r = 0; r < smallRows; r++, row++) {
      const top = y + 4 + row * SMALL_CELL_H;
      ids.slice(r * SMALL_COLS, (r + 1) * SMALL_COLS).forEach((card, c) => {
        const cx = smallOffX + c * SMALL_CELL_W + SMALL_CELL_W / 2;
        placeFigure(app.stage, card, team, cx, top + 46, SMALL_SCALE);
        if (team === 'own') label(root, card, cx - SMALL_CELL_W / 2, top + 52, SMALL_CELL_W, 10);
      });
    }
  }
}
