/**
 * Harness /?harness=clips&unit=knight: plays all clips of a rendered figure in both teams and
 * views, large and in game size. Without `unit` all figures one below the other.
 * Query: speed=<x> (1), still=1 (all pictures of every clip side by side instead of moving).
 * The dots are the anchors: ground (white), head (yellow), tip of the weapon (red); the picture of
 * the hit has a red frame.
 */
import { decodePicture, fetchSheet, type Picture } from '../artLoader.ts';
import {
  CLIP_ATTACK,
  CLIP_IDLE,
  CLIP_NAMES,
  VIEW_BACK,
  VIEW_FRONT,
  artOf,
  frameBox,
  rawFrames,
  type ClipId,
  type UnitArt,
  type ViewId,
} from '../artManifest.ts';
import { ATTACK_TICKS, IDLE_MS } from '../animation.ts';
import { FIGURE_IDS, type FigureId, type Team } from '../figures.ts';

export interface ClipSheet {
  figure: FigureId;
  team: Team;
  art: UnitArt;
  picture: Picture;
}

export async function loadClipSheet(figure: FigureId, team: Team): Promise<ClipSheet | null> {
  const art = artOf(figure);
  const blob = await fetchSheet({ figure, team });
  const picture = blob === null ? null : await decodePicture(blob);
  return art === null || picture === null ? null : { figure, team, art, picture };
}

/** Room for a figure around its ground point, in sheet pixels. */
const ROOM = { left: 95, top: 135, width: 190, height: 165 };

interface ClipCanvas {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  scale: number;
}

export function clipCanvas(parent: HTMLElement, scale: number): ClipCanvas {
  const ratio = window.devicePixelRatio || 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(ROOM.width * scale * ratio);
  canvas.height = Math.round(ROOM.height * scale * ratio);
  canvas.style.width = `${ROOM.width * scale}px`;
  parent.appendChild(canvas);
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('No 2D canvas');
  return { canvas, context, scale: scale * ratio };
}

export function drawClip(
  { canvas, context: c, scale }: ClipCanvas,
  sheet: ClipSheet,
  clip: ClipId,
  view: ViewId,
  index: number,
  anchors = false,
): void {
  const frame = rawFrames(sheet.art.raw, clip, view)[index];
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  if (frame === undefined) return;
  c.setTransform(scale, 0, 0, scale, ROOM.left * scale, ROOM.top * scale);
  const [x, y, w, h] = frame;
  const { width, height, left, top, headX, headY, tipX, tipY } = frameBox(sheet.art.raw, frame);
  c.drawImage(sheet.picture, x, y, w, h, left, top, width, height);
  if (!anchors) return;
  if (clip === CLIP_ATTACK && index === sheet.art.hit) {
    c.strokeStyle = '#ff3030';
    c.strokeRect(-ROOM.left + 1, -ROOM.top + 1, ROOM.width - 2, ROOM.height - 2);
  }
  for (const [color, px, py] of [
    ['#ffffff', 0, 0],
    ['#ffe000', headX, headY],
    ['#ff2020', tipX, tipY],
  ] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(px, py, 2, 0, Math.PI * 2);
    c.fill();
  }
}

/** Natural length of one round of a clip in ms. */
function lengthOf(clip: ClipId, art: UnitArt): number {
  if (clip === CLIP_IDLE) return IDLE_MS;
  if (clip === CLIP_ATTACK) return ATTACK_TICKS * 50;
  return (art.counts[clip] as number) * 80;
}

export async function mountClipsHarness(root: HTMLElement): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const speed = Number.parseFloat(params.get('speed') ?? '') || 1;
  const still = params.get('still') !== null;
  const wanted = params.get('unit');
  const ids = FIGURE_IDS.filter((id) => artOf(id) !== null && (wanted === null || id === wanted));
  document.body.style.cssText = 'margin:0;overflow:auto;background:#74aa5c;';
  root.style.cssText = 'font:600 12px system-ui,sans-serif;color:#fff;';
  if (ids.length === 0) root.textContent = `No rendered figure: ${wanted ?? ''}`;

  const players: ((ms: number) => void)[] = [];
  for (const id of ids) {
    for (const team of ['own', 'enemy'] as const) {
      const sheet = await loadClipSheet(id, team);
      if (sheet === null) continue;
      const title = document.createElement('div');
      title.textContent = `${id} (${team})`;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;align-items:flex-end;';
      root.append(title, row);
      CLIP_NAMES.forEach((name, n) => {
        const clip = n as ClipId;
        const count = sheet.art.counts[clip] as number;
        if (count === 0) return;
        const views =
          sheet.art.raw.clips[name]?.back === undefined ? [VIEW_FRONT] : [VIEW_FRONT, VIEW_BACK];
        for (const view of views as ViewId[]) {
          const box = document.createElement('div');
          box.append(
            `${name} ${view === VIEW_FRONT ? 'front' : 'back'}`,
            document.createElement('br'),
          );
          row.appendChild(box);
          if (still) {
            for (let i = 0; i < count; i++)
              drawClip(clipCanvas(box, 0.8), sheet, clip, view, i, true);
            continue;
          }
          const big = clipCanvas(box, 1.2);
          const small = clipCanvas(box, 0.47);
          players.push((ms) => {
            const i = Math.floor((ms / lengthOf(clip, sheet.art)) * count) % count;
            drawClip(big, sheet, clip, view, i, true);
            drawClip(small, sheet, clip, view, i);
          });
        }
      });
    }
  }
  const frame = (ms: number): void => {
    for (const play of players) play(ms * speed);
    if (players.length > 0) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
