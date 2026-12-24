/**
 * The small pictures of the ambient life, painted once in the style of the figures: few steps of
 * colour and a dark contour. They go into the texture atlas with the effects.
 */
import { PENNANT_STEPS } from './ambientMotion.ts';

type Ctx = CanvasRenderingContext2D;

interface Drawing {
  w: number;
  h: number;
  draw: (c: Ctx) => void;
}

const LINE = '#2a1b3d';

function radial(c: Ctx, w: number, h: number, stops: readonly (readonly [number, string])[]): void {
  c.save();
  c.scale(w / 2, h / 2);
  const g = c.createRadialGradient(1, 1, 0, 1, 1, 1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  c.fillStyle = g;
  c.fillRect(0, 0, 2, 2);
  c.restore();
}

function circle(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

const smoke = (): Drawing => ({
  w: 64,
  h: 64,
  draw(c) {
    const puffs = [
      [32, 35, 19],
      [20, 30, 12],
      [43, 27, 13],
      [31, 21, 12],
    ] as const;
    c.fillStyle = '#b9b4c2';
    for (const [x, y, r] of puffs) circle(c, x, y, r);
    c.fillStyle = '#f3f0f2';
    for (const [x, y, r] of puffs) circle(c, x - 2, y - 3, r - 3);
  },
});

/** Pole and cloth in one picture; the foot of the pole is at the bottom, a fifth from the left. */
const pennant = (step: number): Drawing => ({
  w: 76,
  h: 84,
  draw(c) {
    const phase = (step / PENNANT_STEPS) * Math.PI * 2;
    const wave = (u: number): number => Math.sin(u * 5.2 - phase) * 6 * u;
    const edge = (from: number, to: number, y: (u: number) => number): void => {
      for (let i = 0; i <= 10; i++) {
        const u = from + ((to - from) * i) / 10;
        c.lineTo(17 + 52 * u, y(u));
      }
    };
    const top = (u: number): number => 12 + 13 * u + wave(u);
    const bottom = (u: number): number => 44 - 13 * u + wave(u);
    c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = LINE;
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(15, 80);
    c.lineTo(15, 8);
    c.stroke();
    const cloth = (): void => {
      c.beginPath();
      edge(0, 1, top);
      edge(1, 0, bottom);
      c.closePath();
    };
    cloth();
    c.lineWidth = 5;
    c.stroke();
    c.fillStyle = '#f2c84b';
    c.fill();
    c.save();
    cloth();
    c.clip();
    c.fillStyle = '#fff1c9';
    c.beginPath();
    edge(0, 1, (u) => 21 + 8 * u + wave(u));
    edge(1, 0, (u) => 35 - 8 * u + wave(u));
    c.fill();
    // The folds turned away from the light.
    for (let i = 0; i < 26; i++) {
      const u = i / 25;
      const shade = Math.cos(u * 5.2 - phase);
      if (shade <= 0.15) continue;
      c.fillStyle = `rgba(122, 70, 30, ${0.34 * shade * Math.min(1, u * 3)})`;
      c.fillRect(17 + 52 * u, 0, 2.2, 60);
    }
    c.restore();
    c.strokeStyle = '#a86f3c';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(15, 80);
    c.lineTo(15, 8);
    c.stroke();
    c.fillStyle = LINE;
    circle(c, 15, 7, 6);
    c.fillStyle = '#ffdf73';
    circle(c, 15, 7, 3.6);
  },
});

/** Seen from above, white, so that the tint gives the colour of the wings. */
const butterfly = (): Drawing => ({
  w: 44,
  h: 40,
  draw(c) {
    const wings = (grow: number): void => {
      for (const s of [-1, 1]) {
        c.beginPath();
        c.ellipse(22 + s * 11, 14, 8.5 + grow, 9.5 + grow, s * 0.7, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.ellipse(22 + s * 8.5, 28, 6 + grow, 7 + grow, -s * 0.5, 0, Math.PI * 2);
        c.fill();
      }
    };
    c.fillStyle = LINE;
    wings(2);
    c.fillStyle = '#ffffff';
    wings(0);
    c.fillStyle = 'rgba(42, 27, 61, 0.35)';
    circle(c, 8.5, 12, 2.6);
    circle(c, 35.5, 12, 2.6);
    c.fillStyle = LINE;
    c.beginPath();
    c.ellipse(22, 21, 2.6, 10, 0, 0, Math.PI * 2);
    c.fill();
  },
});

const bubble = (): Drawing => ({
  w: 40,
  h: 40,
  draw(c) {
    c.fillStyle = 'rgba(22, 38, 34, 0.9)';
    circle(c, 20, 20, 18.5);
    c.fillStyle = '#5c8f6c';
    circle(c, 20, 20, 15.5);
    c.fillStyle = '#8fc48a';
    circle(c, 18, 17, 11.5);
    c.fillStyle = '#eaffdc';
    c.beginPath();
    c.ellipse(14, 12.5, 4.6, 3, -0.7, 0, Math.PI * 2);
    c.fill();
  },
});

const mist = (): Drawing => ({
  w: 128,
  h: 48,
  draw(c) {
    radial(c, 128, 48, [
      [0, 'rgba(196, 222, 206, 0.95)'],
      [0.45, 'rgba(196, 222, 206, 0.6)'],
      [1, 'rgba(196, 222, 206, 0)'],
    ]);
  },
});

/** Soft light, white: the tint gives the colour. */
const glow = (): Drawing => ({
  w: 64,
  h: 64,
  draw(c) {
    radial(c, 64, 64, [
      [0, 'rgba(255, 255, 255, 1)'],
      [0.16, 'rgba(255, 255, 255, 0.75)'],
      [0.45, 'rgba(255, 255, 255, 0.24)'],
      [1, 'rgba(255, 255, 255, 0)'],
    ]);
  },
});

const twinkle = (): Drawing => ({
  w: 48,
  h: 48,
  draw(c) {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(24, 1);
    c.quadraticCurveTo(26, 22, 47, 24);
    c.quadraticCurveTo(26, 26, 24, 47);
    c.quadraticCurveTo(22, 26, 1, 24);
    c.quadraticCurveTo(22, 22, 24, 1);
    c.fill();
  },
});

const flake = (): Drawing => ({
  w: 24,
  h: 24,
  draw(c) {
    c.fillStyle = 'rgba(110, 146, 190, 0.55)';
    circle(c, 12, 12.6, 10.6);
    c.fillStyle = '#ffffff';
    circle(c, 12, 11.4, 9);
  },
});

/** A curtain of light: hard lower edge, runs out upwards. */
const aurora = (): Drawing => ({
  w: 128,
  h: 64,
  draw(c) {
    for (let x = 0; x < 128; x++) {
      const u = x / 127;
      const foot = 50 + 8 * Math.sin(u * 9);
      const ray = 0.62 + 0.24 * Math.sin(u * 47) + 0.14 * Math.sin(u * 83 + 1);
      const side = Math.sin(u * Math.PI) ** 1.4;
      const g = c.createLinearGradient(0, foot, 0, foot - 48);
      g.addColorStop(0, 'rgba(255, 255, 255, 0)');
      g.addColorStop(0.12, `rgba(255, 255, 255, ${ray * side})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      c.fillStyle = g;
      c.fillRect(x, foot - 48, 1, 48);
    }
  },
});

/** One picture per entry; those of the pennant have their number behind the name. */
export const AMBIENT_STILLS = {
  lifeSmoke: smoke,
  lifePennant0: () => pennant(0),
  lifePennant1: () => pennant(1),
  lifePennant2: () => pennant(2),
  lifePennant3: () => pennant(3),
  lifePennant4: () => pennant(4),
  lifePennant5: () => pennant(5),
  lifeButterfly: butterfly,
  lifeBubble: bubble,
  lifeMist: mist,
  lifeGlow: glow,
  lifeTwinkle: twinkle,
  lifeFlake: flake,
  lifeAurora: aurora,
} as const;
