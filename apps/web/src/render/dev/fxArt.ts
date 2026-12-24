/** Harness /?harness=fx&sheet=art: all pictures of the effects as they go into the atlas. */
import { ANIMATIONS, FRAMES, STILLS, type Drawing, type FrameName } from '../effectArt.ts';

export function mountFxArt(root: HTMLElement): void {
  document.body.style.cssText = 'margin:0;overflow:auto;background:#7cbb55;';
  root.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;font:600 11px system-ui;color:#12240c';
  let area = 0;
  const add = (name: string, { w, h, draw }: Drawing): void => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.style.display = 'block';
    const c = canvas.getContext('2d');
    if (c !== null) draw(c);
    const box = document.createElement('div');
    box.append(canvas, name);
    root.appendChild(box);
    area += w * h;
  };
  for (const [name, make] of Object.entries(STILLS)) add(name, make());
  for (const name of Object.keys(FRAMES) as FrameName[]) {
    for (let i = 0; i < FRAMES[name]; i++) add(`${name}${i}`, ANIMATIONS[name](i));
  }
  root.append(`${Math.round(area / 1000)} thousand pixels`);
}
