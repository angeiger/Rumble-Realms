/**
 * The pictures of the battle effects (docs/GRAFIK.md 8), painted with Canvas 2D while the texture
 * atlas is built. One hand for all of them: a few flat steps of colour (light core, main tone,
 * dark rim) and firm shapes. Things (arrow, stone, smoke) have the dark outline of the figures,
 * light has none. All chance comes from fixed seeds, so the pictures are always the same.
 *
 * Names with a number are the pictures of an animation (`FRAMES`). Pictures in white and grey are
 * tinted when used; the others have their own colours.
 */

type Ctx = CanvasRenderingContext2D;

/** Outline of the rendered figures. */
export const INK = '#1d1638';

/** Pictures per animation. */
export const FRAMES = {
  /** Fire ball that turns into a ring of smoke. */
  blast: 7,
  /** Cloud of smoke or dust that swells and breaks up (grey). */
  puff: 6,
  /** Splash of acid seen from above: a crown that opens and breaks into drops. */
  acid: 4,
  /** A flame that turns into smoke. */
  fire: 6,
  /** Star of a hit: warm, icy, and the green of the necromancer. */
  star: 4,
  frostStar: 4,
  necroStar: 4,
  /** Trace of a blow, bulging to the right, swung downwards. */
  slash: 4,
  /** Shock wave (white); breaks up. */
  shock: 3,
  /** Fire at the muzzle of a gun, to the right. */
  muzzle: 3,
  /** Ball of fire flying to the right. */
  fireball: 3,
  /** Tails of a meteor and of a skull, their head at the right. */
  comet: 2,
  wisp: 2,
  /** Ribbon of the healing beam, along the width. */
  beam: 3,
  /** Big cloud of the beginning of a round (grey). */
  cloud: 2,
  /** Flame of a burning unit, its foot at the bottom. */
  flame: 3,
} as const;

export type FrameName = keyof typeof FRAMES;

/**
 * Share of the half picture at which the drawing ends. Pictures that show an area are scaled with
 * it, so that their edge lies exactly on the radius of the engine.
 */
export const EDGE = 0.96;
/** The same for the wedge of the flames, whose tip is in the middle of the left side. */
export const CONE_EDGE = 0.98;

export interface Drawing {
  w: number;
  h: number;
  draw: (c: Ctx) => void;
}

/** Numbers 0..1 from a seed (mulberry32). */
function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;

type Lobe = readonly [x: number, y: number, r: number];

function disc(c: Ctx, x: number, y: number, r: number, fill: string): void {
  if (r <= 0) return;
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

function shape(c: Ctx, points: readonly (readonly [number, number])[]): void {
  c.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
  c.closePath();
}

/** Fills the present path and draws its outline. */
function solid(c: Ctx, fill: string, line = 0, ink: string = INK): void {
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (line > 0) {
    c.lineWidth = line * 2;
    c.strokeStyle = ink;
    c.stroke();
  }
  c.fillStyle = fill;
  c.fill();
}

/** Union of discs as the present path. */
function lobePath(c: Ctx, lobes: readonly Lobe[], grow = 0): void {
  c.beginPath();
  for (const [x, y, r] of lobes) {
    c.moveTo(x + r + grow, y);
    c.arc(x, y, Math.max(0, r + grow), 0, TAU);
  }
}

/**
 * A cloud of round lobes: outline around all of them, shaded at the lower right, lit from the
 * upper left like the figures.
 */
function cloud(
  c: Ctx,
  lobes: readonly Lobe[],
  line: number,
  [dark, main, light]: readonly [string, string, string],
  ink: string = INK,
): void {
  lobePath(c, lobes, line);
  c.fillStyle = ink;
  c.fill();
  lobePath(c, lobes);
  c.fillStyle = dark;
  c.fill();
  c.save();
  lobePath(c, lobes);
  c.clip();
  for (const [x, y, r] of lobes) disc(c, x - r * 0.15, y - r * 0.18, r * 0.9, main);
  // Light only on the side that faces it, as crescents, so that the cloud stays one thing.
  let mid = 0;
  for (const [x, y] of lobes) mid += (x + y) / lobes.length;
  for (const [x, y, r] of lobes) {
    if (x + y > mid) continue;
    disc(c, x - r * 0.15, y - r * 0.18, r * 0.76, light);
    disc(c, x + r * 0.04, y + r * 0.06, r * 0.8, main);
  }
  c.restore();
}

/** Cuts a hole with an outline into what is there. */
function hole(c: Ctx, x: number, y: number, r: number, line: number, ink: string = INK): void {
  if (r <= 0) return;
  c.globalCompositeOperation = 'source-atop';
  disc(c, x, y, r + line, ink);
  c.globalCompositeOperation = 'destination-out';
  disc(c, x, y, r, '#000');
  c.globalCompositeOperation = 'source-over';
}

/** Star with `n` points of uneven length around the origin. */
function starPath(c: Ctx, n: number, inner: number, outer: number, seed: number, turn = 0): void {
  const rnd = dice(seed);
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = turn + (i / (n * 2)) * TAU;
    const r = i % 2 === 0 ? outer * (0.74 + 0.26 * rnd()) : inner;
    if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  c.closePath();
}

// ---- clouds and fire ------------------------------------------------------------------

const GREY = ['#a49db4', '#dedae4', '#ffffff'] as const;

/** Lobes of a small cloud, as shares of its half size. */
const PUFF: readonly Lobe[] = [
  [0.02, 0.1, 0.46],
  [-0.46, 0.16, 0.34],
  [0.46, 0.2, 0.3],
  [-0.2, -0.32, 0.38],
  [0.26, -0.24, 0.32],
];

function puff(frame: number): Drawing {
  const s = 88;
  const k = 47;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      if (frame >= 4) {
        // It has come apart: uneven shreds that get smaller, never a ring.
        const shreds: Lobe[][] =
          frame === 4
            ? [
                [
                  [-19, -12, 14],
                  [-5, -17, 10],
                  [-27, 0, 8],
                ],
                [
                  [22, 9, 9],
                  [30, 4, 6],
                ],
              ]
            : [
                [
                  [-23, -17, 8],
                  [-14, -20, 5],
                ],
                [[28, 5, 4.5]],
              ];
        for (const lobes of shreds) cloud(c, lobes, 3, GREY);
        return;
      }
      const size = [0.55, 0.85, 1, 1][frame] as number;
      const lobes = PUFF.map(([x, y, r]): Lobe => [x * k * size, y * k * size, r * k * size]);
      cloud(c, lobes, 3.5, GREY);
      // A big bite from below leaves a crescent.
      if (frame === 3) hole(c, 15, 36, 30, 3);
    },
  };
}

function bigCloud(frame: number): Drawing {
  const w = 208;
  const h = 144;
  return {
    w,
    h,
    draw: (c) => {
      const rnd = dice(frame === 0 ? 5 : 23);
      const lobes: Lobe[] = [[w / 2, h / 2, 46]];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 0.25 * rnd();
        const r = 24 + 14 * rnd();
        lobes.push([w / 2 + Math.cos(a) * 62, h / 2 + Math.sin(a) * 34, r]);
      }
      cloud(c, lobes, 4, GREY);
    },
  };
}

const FIRE = { rim: '#d9481a', main: '#ff8f1f', light: '#ffd23f', core: '#fff8d2' } as const;
const SMOKE = ['#3a2c4d', '#5a4a6b', '#7f6f8c'] as const;

function ringOfLobes(n: number, at: number, size: number, seed: number): Lobe[] {
  const rnd = dice(seed);
  const lobes: Lobe[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.3 * rnd()) / n) * TAU;
    const r = size * (0.75 + 0.35 * rnd());
    // Every lobe touches the same circle, however big it is.
    lobes.push([Math.cos(a) * (at - r), Math.sin(a) * (at - r), r]);
  }
  return lobes;
}

function blast(frame: number): Drawing {
  const s = 184;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const line = 3.5;
      if (frame === 0) {
        starPath(c, 9, edge * 0.42, edge * 0.86, 3);
        solid(c, FIRE.light, 5, FIRE.main);
        starPath(c, 9, edge * 0.3, edge * 0.6, 3);
        solid(c, FIRE.core);
        return;
      }
      if (frame <= 2) {
        const at = frame === 1 ? edge * 0.86 : edge;
        const smoke = ringOfLobes(11, at - line, 27, 7);
        cloud(c, [...smoke, [0, 0, at * 0.7]], line, SMOKE);
        const fire = ringOfLobes(10, at * (frame === 1 ? 0.9 : 0.84), 27, 13);
        lobePath(c, [...fire, [0, 0, at * 0.6]]);
        solid(c, FIRE.main, 3, FIRE.rim);
        lobePath(c, [...ringOfLobes(8, at * 0.64, 20, 17), [-3, -4, at * 0.42]]);
        solid(c, FIRE.light);
        if (frame === 1) {
          lobePath(c, [...ringOfLobes(7, at * 0.44, 14, 19), [-4, -5, at * 0.28]]);
          solid(c, FIRE.core);
        }
        return;
      }
      if (frame === 3) {
        // The ball opens: a ring of smoke with a rest of fire inside.
        cloud(c, ringOfLobes(12, edge - line, 21, 7), line, SMOKE);
        lobePath(c, ringOfLobes(9, edge * 0.8, 12, 37));
        solid(c, FIRE.main, 2.5, FIRE.rim);
        hole(c, 0, 0, edge * 0.6, 3, FIRE.light);
        return;
      }
      // Then single clouds that drift apart, each of a few lobes.
      const rnd = dice(29);
      const n = 6;
      const size = [15, 10.5, 6][frame - 4] as number;
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.45 * rnd()) / n) * TAU;
        const big = size * (0.8 + 0.4 * rnd());
        const at = edge - line - big * (1.35 - 0.1 * (frame - 4));
        const x = Math.cos(a) * at;
        const y = Math.sin(a) * at;
        // Along the ring and a bit to the inside.
        const tx = -Math.sin(a) * big;
        const ty = Math.cos(a) * big;
        const lobes: Lobe[] = [
          [x, y, big],
          [x + tx * 1.05, y + ty * 1.05, big * 0.7],
          [x - tx * 1.1, y - ty * 1.1, big * 0.6],
          [x - Math.cos(a) * big * 0.8, y - Math.sin(a) * big * 0.8, big * 0.6],
        ];
        cloud(c, frame === 6 ? lobes.slice(0, 2) : lobes, line - 0.5, [
          '#4b3d5e',
          '#75668a',
          '#a598b5',
        ]);
        if (frame === 4 && i % 2 === 0) {
          disc(c, x - tx * 0.2, y - ty * 0.2, 6.5, FIRE.rim);
          disc(c, x - tx * 0.2, y - ty * 0.2, 4.5, FIRE.light);
        }
      }
    },
  };
}

function fire(frame: number): Drawing {
  const s = 72;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const rnd = dice(50 + frame);
      const lobes = (r: number, size: number, n: number): Lobe[] => {
        const out: Lobe[] = [[0, 0, r * 0.7]];
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + rnd();
          out.push([Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, size * (0.7 + 0.5 * rnd())]);
        }
        return out;
      };
      if (frame <= 1) {
        lobePath(c, lobes(frame === 0 ? 15 : 22, frame === 0 ? 7 : 11, 6));
        solid(c, FIRE.light, 3, FIRE.main);
        lobePath(c, lobes(frame === 0 ? 10 : 13, 5, 5));
        solid(c, FIRE.core);
      } else if (frame <= 3) {
        lobePath(c, lobes(27, 14, 6));
        solid(c, frame === 2 ? '#ffae2e' : '#f0922a', 3, frame === 2 ? '#d9701a' : '#5a3d4a');
        lobePath(
          c,
          lobes(frame === 2 ? 17 : 11, 7, 5).map(([x, y, r]) => [x - 3, y - 4, r]),
        );
        solid(c, frame === 2 ? '#ffe06a' : '#ffc040');
      } else {
        cloud(c, lobes(frame === 4 ? 23 : 16, frame === 4 ? 11 : 6, 5), 2.5, SMOKE);
      }
    },
  };
}

function acid(frame: number): Drawing {
  const s = 152;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const n = 8;
      const far = [0.62, 0.9, 1, 1][frame] as number;
      const body = [0.36, 0.4, 0.42, 0][frame] as number;
      const drop = [8, 9, 8, 6][frame] as number;
      const layer = (grow: number, dx: number, dy: number, color: string): void => {
        const rnd = dice(137);
        c.fillStyle = color;
        c.beginPath();
        if (body > 0) c.arc(dx, dy, Math.max(0, body * edge + grow), 0, TAU);
        for (let i = 0; i < n; i++) {
          const a = ((i + 0.6 * rnd()) / n) * TAU;
          const r = drop * (0.55 + 0.9 * rnd());
          const at = (edge - 4 - r) * far * (0.62 + 0.38 * rnd());
          const x = Math.cos(a) * at + dx;
          const y = Math.sin(a) * at + dy;
          const w = r * 0.62 + grow;
          c.moveTo(x + r + grow, y);
          c.arc(x, y, Math.max(0.5, r + grow), 0, TAU);
          // The drop hangs on the crown, or trails a tip once it has come off.
          const root = frame === 3 ? at - r * 3 : body * edge * 0.7;
          const wide = frame === 3 ? grow * 0.5 : r * 1.2 + 5 + grow;
          const nx = -Math.sin(a);
          const ny = Math.cos(a);
          const bx = Math.cos(a) * root + dx;
          const by = Math.sin(a) * root + dy;
          c.moveTo(x + nx * w, y + ny * w);
          c.lineTo(bx + nx * wide, by + ny * wide);
          c.lineTo(bx - nx * wide, by - ny * wide);
          c.lineTo(x - nx * w, y - ny * w);
          c.closePath();
        }
        c.fill('nonzero');
      };
      layer(3.5, 0, 0, '#263c14');
      layer(0, 0, 0, '#6f9222');
      layer(-2.5, -1.5, -2, '#a9c93a');
      if (frame < 2) disc(c, -3, -4, edge * body * 0.6, '#f6ffc4');
      if (frame === 2) {
        disc(c, 0, 0, edge * 0.31, '#263c14');
        c.globalCompositeOperation = 'destination-out';
        disc(c, 0, 0, edge * 0.27, '#000');
      }
    },
  };
}

/** Flame with its foot at the bottom; three pictures that lick to different sides. */
function flame(frame: number): Drawing {
  return {
    w: 48,
    h: 64,
    draw: (c) => {
      const lean = [-5, 4, 0][frame] as number;
      const tip = [4, 9, 1][frame] as number;
      const path = (): void => {
        c.beginPath();
        c.moveTo(24 + lean, 3 + tip);
        c.bezierCurveTo(28 + lean, 20, 43, 28, 40, 45);
        c.bezierCurveTo(38, 60, 10, 60, 8, 45);
        c.bezierCurveTo(7, 36, 12, 31, 13 - lean * 0.4, 20 + tip);
        c.bezierCurveTo(17, 25, 21, 24, 24 + lean, 3 + tip);
        c.closePath();
      };
      path();
      solid(c, FIRE.main, 3);
      c.translate(24, 54);
      c.scale(0.62, 0.62);
      c.translate(-24, -54);
      path();
      solid(c, FIRE.light);
      c.translate(24, 56);
      c.scale(0.5, 0.45);
      c.translate(-24, -56);
      path();
      solid(c, FIRE.core);
    },
  };
}

// ---- hits, blows, waves ---------------------------------------------------------------

interface StarColors {
  rim: string;
  main: string;
  core: string;
}

function star(frame: number, { rim, main, core }: StarColors, points: number): Drawing {
  const s = 72;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      if (frame === 0) {
        starPath(c, points, 11, 24, 61);
        solid(c, core, 2.5, main);
      } else if (frame === 1) {
        starPath(c, points, 14, 33, 61);
        solid(c, main, 2.5, rim);
        starPath(c, points, 9, 21, 61);
        solid(c, core);
      } else {
        // The points come off and fly on.
        const rnd = dice(61);
        const from = frame === 2 ? 14 : 24;
        const wide = frame === 2 ? 5 : 2.6;
        for (let i = 0; i < points; i++) {
          const a = (i / points) * TAU;
          const to = from + (frame === 2 ? 19 : 9) * (0.6 + 0.4 * rnd());
          c.save();
          c.rotate(a);
          shape(c, [
            [from, 0],
            [from + 5, -wide],
            [to, 0],
            [from + 5, wide],
          ]);
          solid(c, frame === 2 ? main : core, 2, rim);
          c.restore();
        }
      }
    },
  };
}

/** Crescent between the angles `a0` and `a1` (degrees), thickest at `peak` (0..1). */
function crescent(c: Ctx, r: number, a0: number, a1: number, wide: number, peak: number): void {
  const n = 28;
  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = ((a0 + (a1 - a0) * t) * Math.PI) / 180;
    const u = t < peak ? t / peak : (1 - t) / (1 - peak);
    const w = wide * Math.sin((u * Math.PI) / 2);
    outer.push([Math.cos(a) * r, Math.sin(a) * r]);
    inner.push([Math.cos(a) * (r - w), Math.sin(a) * (r - w)]);
  }
  shape(c, [...outer, ...inner.reverse()]);
}

function slash(frame: number): Drawing {
  const w = 80;
  const h = 128;
  return {
    w,
    h,
    draw: (c) => {
      // Centre of the swing left of the picture, so that the arc is rather flat.
      c.translate(8, h / 2);
      const [a0, a1, wide, peak] = (
        [
          [-72, -4, 17, 0.75],
          [-66, 54, 23, 0.7],
          [-22, 68, 15, 0.7],
          [22, 73, 7, 0.6],
        ] as const
      )[frame] as readonly [number, number, number, number];
      crescent(c, 62, a0, a1, wide, peak);
      solid(c, '#fff0c4', 2.2, '#8a5f3c');
      crescent(c, 61, a0 + 5, a1 - 3, wide * 0.55, peak);
      solid(c, '#ffffff');
    },
  };
}

/** Shock wave: the outer edge is an exact circle, the inner one is uneven. */
function shock(frame: number): Drawing {
  const s = 176;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const wide = [19, 11, 6][frame] as number;
      const rnd = dice(71);
      const steps = 72;
      const band = (r0: number, w0: number, fill: string): void => {
        c.beginPath();
        c.arc(0, 0, r0, 0, TAU);
        for (let i = steps; i >= 0; i--) {
          const a = (i / steps) * TAU;
          const r = r0 - w0 * (0.8 + 0.2 * Math.sin(a * 9) + 0.12 * Math.sin(a * 5 + 1));
          if (i === steps) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.fillStyle = fill;
        c.fill('evenodd');
      };
      band(edge, wide + 5, 'rgba(29,22,56,0.75)');
      band(edge - 2.5, wide, '#c9c3d2');
      band(edge - 2.5, wide * 0.6, '#ffffff');
      if (frame === 2) {
        // Broken into pieces.
        c.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + rnd() * 0.3;
          c.beginPath();
          c.moveTo(0, 0);
          c.arc(0, 0, s, a, a + 0.16 + 0.22 * rnd());
          c.closePath();
          c.fill();
        }
      }
    },
  };
}

// ---- marks on the ground --------------------------------------------------------------

/** Warning circle: an exact ring with four wedges pointing to the middle (white). */
function warn(): Drawing {
  const s = 176;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const ring = (r: number, width: number, color: string): void => {
        c.beginPath();
        c.arc(0, 0, r - width / 2, 0, TAU);
        c.lineWidth = width;
        c.strokeStyle = color;
        c.stroke();
      };
      ring(edge, 11, INK);
      ring(edge - 2.5, 6, '#ffffff');
      for (let i = 0; i < 4; i++) {
        c.save();
        c.rotate((i / 4) * TAU + Math.PI / 4);
        shape(c, [
          [edge - 6, -11],
          [edge - 30, 0],
          [edge - 6, 11],
        ]);
        solid(c, '#ffffff', 2.5);
        c.restore();
      }
      // Dashes inside, so that turning is visible.
      c.setLineDash([14, 13.2]);
      c.beginPath();
      c.arc(0, 0, edge * 0.62, 0, TAU);
      c.lineWidth = 3.5;
      c.strokeStyle = 'rgba(255,255,255,0.8)';
      c.stroke();
    },
  };
}

/** Splash on the ground with rays and drops (white, darker towards the edge). */
function splat(): Drawing {
  const s = 176;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const path = (k: number): void => {
        const rnd = dice(83);
        const n = 13;
        c.beginPath();
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          const b = ((i + 0.5) / n) * TAU;
          const e = ((i + 1) / n) * TAU;
          const far = edge * k * (0.8 + 0.2 * rnd());
          const near = edge * k * (0.5 + 0.1 * rnd());
          if (i === 0) c.moveTo(Math.cos(a) * edge * k * 0.55, Math.sin(a) * edge * k * 0.55);
          c.quadraticCurveTo(
            Math.cos(a) * near,
            Math.sin(a) * near,
            Math.cos(b) * far,
            Math.sin(b) * far,
          );
          c.quadraticCurveTo(
            Math.cos(e) * near,
            Math.sin(e) * near,
            Math.cos(e) * edge * k * 0.55,
            Math.sin(e) * edge * k * 0.55,
          );
        }
        c.closePath();
      };
      path(1);
      solid(c, '#b9b4c4');
      path(0.8);
      solid(c, '#ffffff');
    },
  };
}

/** Cracks in the ground, running from the middle to the exact edge. */
function crack(): Drawing {
  const s = 192;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const rnd = dice(97);
      const cracks: [number, number][][] = [];
      const n = 9;
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.4 * rnd()) / n) * TAU;
        const far = edge * (i % 2 === 0 ? 0.99 : 0.72);
        const mid: [number, number][] = [];
        for (let k = 0; k <= 4; k++) {
          const r = far * (0.14 + (0.86 * k) / 4);
          const b = a + (k === 4 ? 0 : (rnd() - 0.5) * 0.4);
          mid.push([Math.cos(b) * r, Math.sin(b) * r]);
        }
        const nx = -Math.sin(a);
        const ny = Math.cos(a);
        const left = mid.map(([x, y], k): [number, number] => {
          const w = 6.5 * (1 - k / 4);
          return [x + nx * w, y + ny * w];
        });
        const right = mid.map(([x, y], k): [number, number] => {
          const w = 6.5 * (1 - k / 4);
          return [x - nx * w, y - ny * w];
        });
        cracks.push([...left, ...right.reverse()]);
      }
      // Light edge at the lower right: the lit side of the gap.
      c.save();
      c.translate(2.5, 3);
      for (const p of cracks) {
        shape(c, p);
        solid(c, '#f0d8a4', 1);
      }
      c.restore();
      for (const p of cracks) {
        shape(c, p);
        solid(c, '#3b2618', 1.5, '#3b2618');
      }
      starPath(c, 8, 13, 26, 5);
      solid(c, '#3b2618');
    },
  };
}

/** Ice crystals growing out of the ground, up to the exact edge. */
function bloom(): Drawing {
  const s = 208;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const spike = (a: number, r0: number, r1: number, w: number): void => {
        c.save();
        c.rotate(a);
        const at = r0 + (r1 - r0) * 0.62;
        shape(c, [
          [r0, 0],
          [at, -w],
          [r1, 0],
          [at, w],
        ]);
        solid(c, '#6fcdf2', 2.5, '#27508f');
        shape(c, [
          [r0, 0],
          [at, -w],
          [r1, 0],
        ]);
        solid(c, '#eafcff');
        c.restore();
      };
      const rnd = dice(101);
      for (let i = 0; i < 12; i++)
        spike(((i + 0.5) / 12) * TAU, edge * 0.42, edge * (0.68 + 0.1 * rnd()), 7);
      for (let i = 0; i < 12; i++) spike((i / 12) * TAU, edge * 0.36, edge - 2.5, 10);
    },
  };
}

/** Circle of runes (white): glows, so no outline. */
function rune(): Drawing {
  const s = 160;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const strokes = (width: number, color: string): void => {
        c.lineWidth = width;
        c.strokeStyle = color;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        for (const r of [edge - 4, edge * 0.7]) {
          c.beginPath();
          c.arc(0, 0, r, 0, TAU);
          c.stroke();
        }
        for (let k = 0; k < 2; k++) {
          shape(
            c,
            [0, 1, 2].map((i): [number, number] => {
              const a = ((i + k / 2) / 3) * TAU - Math.PI / 2;
              return [Math.cos(a) * edge * 0.68, Math.sin(a) * edge * 0.68];
            }),
          );
          c.stroke();
        }
        for (let i = 0; i < 8; i++) {
          c.save();
          c.rotate((i / 8) * TAU);
          c.translate(edge * 0.835, 0);
          c.beginPath();
          if (i % 2 === 0) {
            c.moveTo(-5, -5);
            c.lineTo(5, 0);
            c.lineTo(-5, 5);
          } else {
            c.moveTo(-5, 0);
            c.lineTo(5, 0);
            c.moveTo(0, -5);
            c.lineTo(3, 5);
          }
          c.stroke();
          c.restore();
        }
      };
      strokes(8, 'rgba(150,150,150,0.75)');
      strokes(3.2, '#ffffff');
    },
  };
}

/** Outline of a pool that just touches the edge with its bulges. */
function poolPath(c: Ctx, r: number, wave: number): void {
  c.beginPath();
  for (let i = 0; i <= 90; i++) {
    const a = (i / 90) * TAU;
    const k = 1 - wave * (0.5 - 0.3 * Math.sin(a * 7 + 0.6) - 0.2 * Math.sin(a * 3 + 2));
    if (i === 0) c.moveTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
    else c.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
  }
  c.closePath();
}

function puddle(): Drawing {
  const s = 184;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      poolPath(c, edge - 5, 0.15);
      solid(c, '#5f7d1c', 5, '#22340f');
      c.save();
      poolPath(c, edge - 5, 0.15);
      c.clip();
      c.translate(-5, -6);
      poolPath(c, edge * 0.93, 0.16);
      solid(c, '#86a42c');
      c.translate(3, 5);
      poolPath(c, edge * 0.66, 0.22);
      solid(c, '#9dbb3c');
      c.restore();
      // Shine at the upper left, and rings where bubbles have burst.
      c.lineCap = 'round';
      c.strokeStyle = '#e2f59a';
      c.lineWidth = 6;
      c.beginPath();
      c.arc(0, 0, edge * 0.74, Math.PI * 1.08, Math.PI * 1.36);
      c.stroke();
      c.beginPath();
      c.arc(0, 0, edge * 0.74, Math.PI * 1.43, Math.PI * 1.47);
      c.stroke();
      c.lineWidth = 3;
      for (const [x, y, r] of [
        [0.34, 0.3, 9],
        [-0.3, 0.42, 6],
        [0.45, -0.26, 6],
        [-0.12, -0.14, 8],
      ] as const) {
        c.strokeStyle = '#5f7d1c';
        c.beginPath();
        c.arc(x * edge, y * edge, r, 0, TAU);
        c.stroke();
      }
    },
  };
}

/** Cloud of spores: dense at its exact edge, thin in the middle. */
function spores(): Drawing {
  const s = 184;
  const edge = (s / 2) * EDGE;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      const outer = ringOfLobes(13, edge - 3, 20, 107);
      cloud(c, [...outer, [0, 0, edge * 0.72]], 3, ['#6a45ad', '#8b62d0', '#b795f0'], '#2c1a55');
      // The middle is a thin haze, so that the ground and the feet stay visible.
      const middle = [...ringOfLobes(11, edge * 0.74, 15, 109), [0, 0, edge * 0.58] as Lobe];
      c.globalCompositeOperation = 'destination-out';
      lobePath(c, middle);
      c.fill();
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = 'rgba(172,104,255,0.84)';
      c.fill();
      const rnd = dice(113);
      for (let i = 0; i < 14; i++) {
        const a = rnd() * TAU;
        const r = edge * (0.15 + 0.68 * rnd());
        disc(c, Math.cos(a) * r, Math.sin(a) * r, 2.5 + 2 * rnd(), '#d6ff70');
      }
    },
  };
}

/** Wedge of 90 degrees with its tip at the left centre: the ground the flames reach. */
function cone(): Drawing {
  const w = 160;
  const h = 232;
  const edge = w * CONE_EDGE;
  return {
    w,
    h,
    draw: (c) => {
      c.translate(0, h / 2);
      const wedge = (r: number, half: number, teeth: number): void => {
        c.beginPath();
        c.moveTo(0, 0);
        const n = 11;
        for (let i = 0; i <= n * 2; i++) {
          const a = -half + (i / (n * 2)) * 2 * half;
          const k = i % 2 === 1 ? 1 : 1 - teeth;
          c.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
        }
        c.closePath();
      };
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, edge, -Math.PI / 4, Math.PI / 4);
      c.closePath();
      c.fillStyle = '#9a5a1a';
      c.fill();
      wedge(edge * 0.985, Math.PI / 4.1, 0.05);
      solid(c, '#ffb52e');
      wedge(edge * 0.74, Math.PI / 5, 0.16);
      solid(c, '#ffd95c');
      wedge(edge * 0.46, Math.PI / 6.5, 0.2);
      solid(c, '#fff3bd');
    },
  };
}

// ---- projectiles ----------------------------------------------------------------------

function arrow(): Drawing {
  return {
    w: 88,
    h: 28,
    draw: (c) => {
      c.translate(0, 14);
      c.lineCap = 'round';
      for (const [width, color] of [
        [9, INK],
        [4.5, '#c98442'],
      ] as const) {
        c.beginPath();
        c.moveTo(12, 0);
        c.lineTo(66, 0);
        c.lineWidth = width;
        c.strokeStyle = color;
        c.stroke();
      }
      for (const side of [-1, 1]) {
        shape(c, [
          [5, side * 8],
          [20, side * 8],
          [29, 0],
          [12, 0],
        ]);
        solid(c, side < 0 ? '#ffffff' : '#e6d9bd', 2.5);
      }
      shape(c, [
        [61, -9],
        [84, 0],
        [61, 9],
        [66, 0],
      ]);
      solid(c, '#a9b2cb', 2.5);
      shape(c, [
        [61, -9],
        [84, 0],
        [66, 0],
      ]);
      solid(c, '#f2f5ff');
    },
  };
}

/** A ball lit from the upper left. */
function ball(
  c: Ctx,
  x: number,
  y: number,
  r: number,
  tones: readonly string[],
  line: number,
): void {
  const [dark, main, light, shine] = tones as [string, string, string, string];
  disc(c, x, y, r + line, INK);
  disc(c, x, y, r, dark);
  c.save();
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.clip();
  disc(c, x - r * 0.18, y - r * 0.2, r * 0.9, main);
  disc(c, x - r * 0.3, y - r * 0.34, r * 0.5, light);
  c.restore();
  disc(c, x - r * 0.38, y - r * 0.42, r * 0.2, shine);
}

function bullet(): Drawing {
  return {
    w: 36,
    h: 36,
    draw: (c) => ball(c, 18, 18, 13, ['#3a3f58', '#5d6480', '#98a1bb', '#ffffff'], 3.5),
  };
}

function shell(): Drawing {
  return {
    w: 60,
    h: 60,
    draw: (c) => {
      ball(c, 30, 30, 24, ['#4d6a1a', '#7ba428', '#a8d13a', '#f4ffc0'], 4);
      // Glowing acid shows through a crack; it makes the tumbling visible.
      c.save();
      c.beginPath();
      c.arc(30, 30, 24, 0, TAU);
      c.clip();
      shape(c, [
        [4, 38],
        [18, 33],
        [28, 40],
        [40, 33],
        [58, 40],
        [56, 48],
        [41, 42],
        [28, 49],
        [17, 41],
        [4, 47],
      ]);
      solid(c, '#efff7a', 2.5, '#35501a');
      c.restore();
    },
  };
}

/** Flames streaming to the left from a head at (`x`, 0) of radius `r`. */
function tail(c: Ctx, x: number, r: number, long: number, lick: number): void {
  c.beginPath();
  c.moveTo(x, -r);
  c.quadraticCurveTo(x - long * 0.45, -r * 1.05, x - long * 0.78, -r * (0.75 + 0.2 * lick));
  c.quadraticCurveTo(x - long * 0.55, -r * 0.35, x - long * 0.62, -r * 0.25);
  c.quadraticCurveTo(x - long * 0.8, -r * 0.1, x - long, r * 0.2 * lick);
  c.quadraticCurveTo(x - long * 0.7, r * 0.25, x - long * 0.58, r * 0.35);
  c.quadraticCurveTo(x - long * 0.7, r * 0.6, x - long * 0.84, r * (0.85 - 0.15 * lick));
  c.quadraticCurveTo(x - long * 0.4, r * 1.1, x, r);
  c.arc(x, 0, r, Math.PI / 2, -Math.PI / 2, true);
  c.closePath();
}

function fireball(frame: number): Drawing {
  const lick = [1, -0.6, 0.2][frame] as number;
  return {
    w: 96,
    h: 56,
    draw: (c) => {
      c.translate(0, 28);
      tail(c, 68, 23, 62, lick);
      solid(c, FIRE.main, 3.5, '#b8330f');
      tail(c, 69, 16, 42, -lick);
      solid(c, FIRE.light);
      disc(c, 71, 0, 10.5, FIRE.core);
    },
  };
}

function comet(frame: number): Drawing {
  const lick = frame === 0 ? 1 : -0.7;
  return {
    w: 192,
    h: 96,
    draw: (c) => {
      c.translate(0, 48);
      tail(c, 146, 41, 140, lick);
      solid(c, '#55405f', 4);
      tail(c, 148, 34, 118, -lick);
      solid(c, FIRE.main, 3, FIRE.rim);
      tail(c, 150, 24, 82, lick);
      solid(c, FIRE.light);
    },
  };
}

function wisp(frame: number): Drawing {
  const lick = frame === 0 ? 1 : -0.7;
  return {
    w: 96,
    h: 56,
    draw: (c) => {
      c.translate(0, 28);
      tail(c, 68, 23, 64, lick);
      solid(c, '#3fd45a', 3.5, '#14603a');
      tail(c, 69, 15, 40, -lick);
      solid(c, '#c4ff9a');
    },
  };
}

function skull(): Drawing {
  return {
    w: 48,
    h: 52,
    draw: (c) => {
      c.beginPath();
      c.arc(24, 21, 17, Math.PI * 0.82, Math.PI * 0.18);
      c.lineTo(34, 45);
      c.lineTo(14, 45);
      c.closePath();
      solid(c, '#c9dcae', 3.5);
      c.beginPath();
      c.arc(22, 19, 14, 0, TAU);
      solid(c, '#f6ffe2');
      for (const x of [17, 31]) {
        disc(c, x, 25, 5.5, INK);
        disc(c, x - 0.5, 25.5, 2.4, '#7dff6a');
      }
      c.strokeStyle = INK;
      c.lineWidth = 2.5;
      c.beginPath();
      for (const x of [20, 24, 28]) {
        c.moveTo(x, 38);
        c.lineTo(x, 45);
      }
      c.stroke();
    },
  };
}

function shard(): Drawing {
  return {
    w: 76,
    h: 32,
    draw: (c) => {
      c.translate(0, 16);
      shape(c, [
        [5, 0],
        [22, -11],
        [52, -9],
        [72, 0],
        [52, 9],
        [22, 11],
      ]);
      solid(c, '#63c6f0', 3);
      shape(c, [
        [5, 0],
        [22, -11],
        [52, -9],
        [72, 0],
      ]);
      solid(c, '#c5f3ff');
      shape(c, [
        [20, -3],
        [26, -8],
        [50, -6],
        [62, -1.5],
      ]);
      solid(c, '#ffffff');
    },
  };
}

function rock(): Drawing {
  return {
    w: 88,
    h: 88,
    draw: (c) => {
      c.translate(44, 44);
      const rnd = dice(127);
      const edge = Array.from({ length: 10 }, (_, i): [number, number] => {
        const a = (i / 10) * TAU;
        const r = 33 + 6 * rnd();
        return [Math.cos(a) * r, Math.sin(a) * r];
      });
      shape(c, edge);
      solid(c, '#5a3d42', 4);
      c.save();
      shape(c, edge);
      c.clip();
      disc(c, -8, -9, 31, '#855950');
      disc(c, -14, -16, 16, '#b07c62');
      c.lineCap = 'round';
      for (const [width, color] of [
        [8, '#e2521a'],
        [3.5, '#ffd84a'],
      ] as const) {
        c.lineWidth = width;
        c.strokeStyle = color;
        c.beginPath();
        c.moveTo(-34, 8);
        c.lineTo(-10, 12);
        c.lineTo(2, -4);
        c.lineTo(22, -8);
        c.lineTo(36, -24);
        c.moveTo(-10, 12);
        c.lineTo(-2, 34);
        c.moveTo(2, -4);
        c.lineTo(-4, -22);
        c.stroke();
      }
      c.restore();
    },
  };
}

function muzzle(frame: number): Drawing {
  return {
    w: 88,
    h: 72,
    draw: (c) => {
      c.translate(6, 36);
      const jet = (k: number): void =>
        shape(c, [
          [0, -5 * k],
          [20 * k, -14 * k],
          [30 * k, -30 * k],
          [38 * k, -12 * k],
          [76 * k, 0],
          [38 * k, 12 * k],
          [30 * k, 30 * k],
          [20 * k, 14 * k],
          [0, 5 * k],
        ]);
      if (frame === 2) {
        cloud(
          c,
          [
            [22, -10, 9],
            [38, 4, 11],
            [20, 11, 8],
            [54, -6, 7],
          ],
          3,
          ['#8f8798', '#d8d3dc', '#ffffff'],
        );
        return;
      }
      jet(frame === 0 ? 0.72 : 1);
      solid(c, FIRE.light, 3, frame === 0 ? FIRE.main : FIRE.rim);
      jet(frame === 0 ? 0.5 : 0.6);
      solid(c, FIRE.core);
    },
  };
}

// ---- healing, light, small things -----------------------------------------------------

function beam(frame: number): Drawing {
  const w = 160;
  const h = 40;
  return {
    w,
    h,
    draw: (c) => {
      const ribbon = (wide: number, color: string): void => {
        const at = (x: number): number => h / 2 + 4 * Math.sin((x / w) * TAU * 2 + frame * 2.2);
        const half = (x: number): number =>
          wide *
          Math.min(1, 0.35 + 6 * Math.min(x / w, 1 - x / w)) *
          (0.86 + 0.14 * Math.sin(x * 0.21));
        c.beginPath();
        for (let x = 1; x < w; x += 3) c.lineTo(x, at(x) - half(x));
        for (let x = w - 2; x > 0; x -= 3) c.lineTo(x, at(x) + half(x));
        c.closePath();
        c.fillStyle = color;
        c.fill();
      };
      const k = [1, 0.8, 0.45][frame] as number;
      ribbon(14 * k, '#2f9e58');
      ribbon(11 * k, '#7df0a0');
      ribbon(5 * k, '#ffffff');
    },
  };
}

/** Pillar of light, its foot at the bottom. */
function column(): Drawing {
  const w = 72;
  const h = 176;
  return {
    w,
    h,
    draw: (c) => {
      for (const [half, top, color] of [
        [31, 26, 'rgba(255,200,58,0.55)'],
        [23, 12, 'rgba(255,232,130,0.85)'],
        [12, 2, '#fffbe6'],
      ] as const) {
        c.beginPath();
        c.moveTo(w / 2 - half * 0.8, top + 12);
        c.lineTo(w / 2, top);
        c.lineTo(w / 2 + half * 0.8, top + 12);
        c.lineTo(w / 2 + half, h - 16);
        c.ellipse(w / 2, h - 16, half, half * 0.42, 0, 0, Math.PI);
        c.closePath();
        c.fillStyle = color;
        c.fill();
      }
    },
  };
}

function petal(): Drawing {
  return {
    w: 32,
    h: 24,
    draw: (c) => {
      c.beginPath();
      c.moveTo(3, 12);
      c.quadraticCurveTo(12, 0, 24, 4);
      c.quadraticCurveTo(32, 12, 24, 20);
      c.quadraticCurveTo(12, 24, 3, 12);
      c.closePath();
      solid(c, '#ff9ad6', 2.2);
      c.beginPath();
      c.ellipse(18, 9, 7, 3.2, -0.1, 0, TAU);
      c.fillStyle = '#ffe0f4';
      c.fill();
    },
  };
}

function plus(): Drawing {
  return {
    w: 36,
    h: 36,
    draw: (c) => {
      const cross = (a: number, b: number): void =>
        shape(c, [
          [18 - a, 18 - b],
          [18 + a, 18 - b],
          [18 + a, 18 - a],
          [18 + b, 18 - a],
          [18 + b, 18 + a],
          [18 + a, 18 + a],
          [18 + a, 18 + b],
          [18 - a, 18 + b],
          [18 - a, 18 + a],
          [18 - b, 18 + a],
          [18 - b, 18 - a],
          [18 - a, 18 - a],
        ]);
      cross(5, 14);
      solid(c, '#46d873', 3);
      c.translate(-1, -1);
      cross(2.2, 10.5);
      solid(c, '#d8ffdf');
    },
  };
}

/** Splinter of stone, ice or earth (grey). */
function chip(): Drawing {
  return {
    w: 32,
    h: 32,
    draw: (c) => {
      const p: [number, number][] = [
        [5, 18],
        [12, 5],
        [25, 8],
        [27, 20],
        [15, 27],
      ];
      shape(c, p);
      solid(c, '#a9a4b2', 3);
      shape(c, [
        [5, 18],
        [12, 5],
        [25, 8],
        [16, 16],
      ]);
      solid(c, '#ffffff');
    },
  };
}

function bone(): Drawing {
  return {
    w: 48,
    h: 24,
    draw: (c) => {
      const lobes: Lobe[] = [
        [9, 8, 5],
        [9, 16, 5],
        [39, 8, 5],
        [39, 16, 5],
      ];
      lobePath(c, lobes, 3);
      c.rect(6, 5.5, 36, 13);
      c.fillStyle = INK;
      c.fill();
      lobePath(c, lobes);
      c.rect(9, 8.5, 30, 7);
      c.fillStyle = '#cfc29a';
      c.fill();
      lobePath(
        c,
        lobes.map(([x, y, r]) => [x - 0.8, y - 1.2, r * 0.75]),
      );
      c.rect(9, 8.5, 30, 4);
      c.fillStyle = '#fbf5df';
      c.fill();
    },
  };
}

/** Glowing splinter flying to the right (grey: light head, darker tail). */
function streak(): Drawing {
  return {
    w: 64,
    h: 16,
    draw: (c) => {
      shape(c, [
        [1, 8],
        [46, 1.5],
        [62, 8],
        [46, 14.5],
      ]);
      solid(c, '#b4b0bc');
      shape(c, [
        [18, 8],
        [47, 4],
        [58, 8],
        [47, 12],
      ]);
      solid(c, '#ffffff');
    },
  };
}

function spark(): Drawing {
  return {
    w: 40,
    h: 40,
    draw: (c) => {
      const path = (r: number): void => {
        c.beginPath();
        c.moveTo(20, 20 - r);
        c.quadraticCurveTo(22, 18, 20 + r, 20);
        c.quadraticCurveTo(22, 22, 20, 20 + r);
        c.quadraticCurveTo(18, 22, 20 - r, 20);
        c.quadraticCurveTo(18, 18, 20, 20 - r);
        c.closePath();
      };
      path(16);
      solid(c, '#ffffff', 2.5);
    },
  };
}

function speck(): Drawing {
  return {
    w: 24,
    h: 24,
    draw: (c) => ball(c, 12, 12, 7.5, ['#a9a4b2', '#e6e2ec', '#ffffff', '#ffffff'], 2.5),
  };
}

function bubble(): Drawing {
  return {
    w: 36,
    h: 36,
    draw: (c) => {
      disc(c, 18, 18, 14.5, 'rgba(29,22,56,0.8)');
      disc(c, 18, 18, 12, '#ffffff');
      c.globalCompositeOperation = 'destination-out';
      disc(c, 18, 18, 8.5, 'rgba(0,0,0,0.6)');
      c.globalCompositeOperation = 'source-over';
      c.lineCap = 'round';
      c.strokeStyle = '#ffffff';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(18, 18, 6.5, Math.PI * 1.05, Math.PI * 1.5);
      c.stroke();
    },
  };
}

// ---- states of units ------------------------------------------------------------------

function snow(): Drawing {
  return {
    w: 64,
    h: 64,
    draw: (c) => {
      c.translate(32, 32);
      c.lineCap = 'round';
      for (const [color, width] of [
        [INK, 10],
        ['#8fdcff', 5.5],
        ['#ffffff', 2.5],
      ] as const) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const at = (r: number, b: number): [number, number] => [
            Math.cos(a + b) * r,
            Math.sin(a + b) * r,
          ];
          c.moveTo(0, 0);
          c.lineTo(...at(25, 0));
          c.moveTo(...at(14, 0));
          c.lineTo(...at(22, 0.36));
          c.moveTo(...at(14, 0));
          c.lineTo(...at(22, -0.36));
        }
        c.stroke();
      }
    },
  };
}

/** Block of ice around a frozen unit: see-through in the middle, faceted at the edge. */
function ice(): Drawing {
  return {
    w: 96,
    h: 112,
    draw: (c) => {
      const block: [number, number][] = [
        [20, 10],
        [52, 4],
        [80, 14],
        [91, 48],
        [88, 92],
        [66, 107],
        [26, 106],
        [6, 88],
        [6, 40],
      ];
      shape(c, block);
      c.lineJoin = 'round';
      c.lineWidth = 6;
      c.strokeStyle = INK;
      c.stroke();
      c.fillStyle = 'rgba(126,214,247,0.55)';
      c.fill();
      c.save();
      shape(c, block);
      c.clip();
      for (const p of [
        [
          [20, 10],
          [52, 4],
          [44, 20],
          [22, 30],
        ],
        [
          [6, 40],
          [20, 10],
          [22, 30],
          [18, 62],
        ],
      ] as [number, number][][]) {
        shape(c, p);
        c.fillStyle = 'rgba(255,255,255,0.8)';
        c.fill();
      }
      for (const p of [
        [
          [88, 92],
          [66, 107],
          [70, 88],
          [91, 48],
        ],
        [
          [66, 107],
          [26, 106],
          [34, 94],
          [70, 88],
        ],
      ] as [number, number][][]) {
        shape(c, p);
        c.fillStyle = 'rgba(62,150,214,0.65)';
        c.fill();
      }
      c.restore();
    },
  };
}

/** Shield bubble (white): firm rim, a shine, hardly any filling. */
function shield(): Drawing {
  return {
    w: 128,
    h: 128,
    draw: (c) => {
      c.translate(64, 64);
      disc(c, 0, 0, 60, 'rgba(29,22,56,0.55)');
      disc(c, 0, 0, 57.5, '#ffffff');
      c.globalCompositeOperation = 'destination-out';
      disc(c, 0, 0, 52, 'rgba(0,0,0,0.6)');
      disc(c, 2, 2, 46, 'rgba(0,0,0,0.6)');
      c.globalCompositeOperation = 'source-over';
      c.lineCap = 'round';
      c.strokeStyle = '#ffffff';
      c.lineWidth = 7;
      c.beginPath();
      c.arc(0, 0, 42, Math.PI * 1.06, Math.PI * 1.34);
      c.stroke();
      c.beginPath();
      c.arc(0, 0, 42, Math.PI * 1.42, Math.PI * 1.45);
      c.stroke();
    },
  };
}

/** Ring of small flames around a unit with a heat shield. */
function heat(): Drawing {
  return {
    w: 128,
    h: 128,
    draw: (c) => {
      c.translate(64, 64);
      const ring = (r: number, long: number, fill: string, line: number, rim: string): void => {
        const n = 14;
        c.beginPath();
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          const b = ((i + 0.75) / n) * TAU;
          const e = ((i + 1) / n) * TAU;
          if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          c.quadraticCurveTo(
            Math.cos(b) * r * 1.02,
            Math.sin(b) * r * 1.02,
            Math.cos(b) * (r + long * (i % 2 === 0 ? 1 : 0.65)),
            Math.sin(b) * (r + long * (i % 2 === 0 ? 1 : 0.65)),
          );
          c.lineTo(Math.cos(e) * r, Math.sin(e) * r);
        }
        c.closePath();
        solid(c, fill, line, rim);
      };
      ring(47, 13, FIRE.main, 2.5, FIRE.rim);
      ring(45, 7, FIRE.light, 0, INK);
      c.globalCompositeOperation = 'destination-out';
      disc(c, 0, 0, 41, '#000');
    },
  };
}

/** Rays of light behind a strengthened unit (white): two flat steps, no outline. */
function aura(): Drawing {
  const s = 144;
  return {
    w: s,
    h: s,
    draw: (c) => {
      c.translate(s / 2, s / 2);
      starPath(c, 12, 46, 70, 131);
      solid(c, 'rgba(255,255,255,0.5)');
      starPath(c, 12, 38, 58, 131);
      solid(c, 'rgba(255,255,255,0.85)');
    },
  };
}

/** Two arrow heads pointing up: more damage. */
function arrowUp(): Drawing {
  return {
    w: 40,
    h: 48,
    draw: (c) => {
      for (const y of [18, 0]) {
        const head: [number, number][] = [
          [20, 4 + y],
          [36, 20 + y],
          [36, 28 + y],
          [20, 14 + y],
          [4, 28 + y],
          [4, 20 + y],
        ];
        shape(c, head);
        solid(c, '#ffb52e', 3);
        shape(c, [
          [20, 4 + y],
          [4, 20 + y],
          [4, 24 + y],
          [20, 9 + y],
        ]);
        solid(c, '#fff2a8');
      }
    },
  };
}

/** Soft shadow under a unit; the only picture with a gradient. */
function dot(): Drawing {
  return {
    w: 64,
    h: 64,
    draw: (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    },
  };
}

/** Plain disc (white), for shadows of flying things and the ground of marks. */
function flat(): Drawing {
  return { w: 96, h: 96, draw: (c) => disc(c, 48, 48, 48 * EDGE, '#ffffff') };
}

function white(): Drawing {
  return {
    w: 4,
    h: 4,
    draw: (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 4, 4);
    },
  };
}

/** Pictures that stand alone. */
export const STILLS = {
  dot,
  flat,
  white,
  warn,
  splat,
  crack,
  bloom,
  rune,
  puddle,
  spores,
  cone,
  arrow,
  bullet,
  shell,
  skull,
  shard,
  rock,
  column,
  petal,
  plus,
  chip,
  bone,
  streak,
  spark,
  speck,
  bubble,
  snow,
  ice,
  shield,
  heat,
  aura,
  arrowUp,
} as const satisfies Record<string, () => Drawing>;

export type StillName = keyof typeof STILLS;

const WARM: StarColors = { rim: '#c9651e', main: '#ffd84a', core: '#ffffff' };
const COLD: StarColors = { rim: '#2f6fb0', main: '#9be8ff', core: '#ffffff' };
const GREEN: StarColors = { rim: '#17693c', main: '#7dff6a', core: '#f4ffe0' };

/** Picture `frame` of an animation. */
export const ANIMATIONS: Readonly<Record<FrameName, (frame: number) => Drawing>> = {
  blast,
  puff,
  fire,
  acid,
  star: (i) => star(i, WARM, 9),
  frostStar: (i) => star(i, COLD, 8),
  necroStar: (i) => star(i, GREEN, 8),
  slash,
  shock,
  muzzle,
  fireball,
  comet,
  wisp,
  beam,
  cloud: bigCloud,
  flame,
};
