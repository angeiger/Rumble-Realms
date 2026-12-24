/**
 * All sound effects, synthesized from oscillators and noise (D-100): no sound files, no
 * foreign sounds. A cue gets the start time `t`, a loudness factor `g` and a pitch factor `r`
 * (about 1, varied a little per play) and returns its length in seconds.
 */
import { midiToHz, noteToMidi } from './notes.ts';
import { noise, tone, type Synth } from './synth.ts';

export type CueId =
  | 'click'
  | 'preview'
  | 'play'
  | 'special'
  | 'myTurn'
  | 'tick'
  | 'battleStart'
  | 'melee'
  | 'arrow'
  | 'gun'
  | 'magic'
  | 'fire'
  | 'lob'
  | 'blast'
  | 'explosion'
  | 'quake'
  | 'nova'
  | 'heal'
  | 'death'
  | 'jump'
  | 'summon'
  | 'zone'
  | 'lifeLost'
  | 'roundWin'
  | 'roundLose'
  | 'roundDraw'
  | 'matchWin'
  | 'matchLose'
  | 'packShake'
  | 'packOpen'
  | 'packReward'
  | 'levelUp';

type CueFn = (s: Synth, t: number, g: number, r: number) => number;

export interface CueDef {
  fn: CueFn;
  /** Shortest time between two plays in seconds; sounds in between are merged into the next one. */
  gap: number;
  /** How much louder merged sounds may make the next one (0 = not at all). */
  crowd: number;
  /** 0: battle noise, may be dropped; 1: interface and jingles, may use reserve voices. */
  priority: 0 | 1;
  /** Random pitch variation, +/- fraction. */
  pitchVar: number;
  /** Loudness of the cue itself. */
  gain: number;
}

const hz = (name: string): number => midiToHz(noteToMidi(name));

/** Plays notes one after the other: `names[i]` at `t + i * step`. */
function run(
  s: Synth,
  type: OscillatorType,
  t: number,
  names: readonly string[],
  step: number,
  len: number,
  peak: number,
  r: number,
): void {
  for (let i = 0; i < names.length; i++) {
    tone(s, type, t + i * step, len, hz(names[i] as string) * r, hz(names[i] as string) * r, peak);
  }
}

// ---- interface ---------------------------------------------------------------------------

const click: CueFn = (s, t, g, r) => {
  tone(s, 'triangle', t, 0.07, 700 * r, 1100 * r, 0.22 * g, 0.003);
  return 0.08;
};

const preview: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.12, 520 * r, 980 * r, 0.3 * g);
  tone(s, 'triangle', t + 0.04, 0.1, 1040 * r, 1300 * r, 0.12 * g);
  return 0.16;
};

/** A card is played: a cheerful "bloop" upwards. */
const play: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.16, 330 * r, 760 * r, 0.34 * g);
  tone(s, 'triangle', t + 0.05, 0.14, 990 * r, 1480 * r, 0.14 * g);
  noise(s, 'bandpass', t, 0.08, 2600, 5200, 1.2, 0.05 * g);
  return 0.22;
};

/** Special card (double pack, upgrade): a sparkling arpeggio. */
const special: CueFn = (s, t, g, r) => {
  run(s, 'triangle', t, ['C5', 'E5', 'G5', 'C6', 'E6'], 0.065, 0.22, 0.2 * g, r);
  noise(s, 'highpass', t + 0.2, 0.3, 6000, 9000, 0.7, 0.05 * g);
  return 0.6;
};

/** Own turn begins: two soft bell notes. */
const myTurn: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.28, 660 * r, 660 * r, 0.28 * g, 0.008);
  tone(s, 'sine', t + 0.12, 0.4, 880 * r, 880 * r, 0.28 * g, 0.008);
  tone(s, 'sine', t + 0.12, 0.3, 1760 * r, 1760 * r, 0.06 * g, 0.008);
  return 0.55;
};

/** One second of the urgent clock: a dry wooden tick. */
const tick: CueFn = (s, t, g, r) => {
  tone(s, 'square', t, 0.05, 1500 * r, 900 * r, 0.12 * g, 0.002);
  noise(s, 'bandpass', t, 0.04, 2400, 1800, 3, 0.1 * g, 0.002);
  return 0.07;
};

/** The fight begins: a short brassy fanfare with a cymbal. */
const battleStart: CueFn = (s, t, g, r) => {
  const notes = ['G4', 'C5', 'E5'];
  for (let i = 0; i < notes.length; i++) {
    const f = hz(notes[i] as string) * r;
    const len = i === 2 ? 0.5 : 0.14;
    tone(s, 'sawtooth', t + i * 0.12, len, f, f, 0.1 * g, 0.01);
    tone(s, 'square', t + i * 0.12, len, f * 2, f * 2, 0.04 * g, 0.01);
  }
  noise(s, 'highpass', t + 0.24, 0.5, 7000, 5000, 0.6, 0.07 * g, 0.01);
  return 0.8;
};

// ---- battle ------------------------------------------------------------------------------

/** Melee hit: a dull thump with a bit of crunch. */
const melee: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.1, 200 * r, 70 * r, 0.4 * g, 0.002);
  noise(s, 'lowpass', t, 0.07, 1800, 600, 0.8, 0.22 * g, 0.002);
  return 0.12;
};

/** Arrow: a twang and a whoosh. */
const arrow: CueFn = (s, t, g, r) => {
  tone(s, 'triangle', t, 0.11, 1100 * r, 380 * r, 0.2 * g, 0.002);
  noise(s, 'bandpass', t, 0.12, 3200, 1200, 1.5, 0.08 * g, 0.004);
  return 0.14;
};

/** Musket: a bang. */
const gun: CueFn = (s, t, g, r) => {
  noise(s, 'lowpass', t, 0.16, 3400, 400, 0.7, 0.34 * g, 0.001);
  tone(s, 'sine', t, 0.14, 150 * r, 45 * r, 0.4 * g, 0.001);
  return 0.18;
};

/** Magic bolt: a sparkling glide upwards. */
const magic: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.22, 560 * r, 1500 * r, 0.22 * g, 0.01);
  tone(s, 'triangle', t + 0.02, 0.2, 1120 * r, 2400 * r, 0.1 * g, 0.01);
  noise(s, 'highpass', t, 0.14, 5000, 8000, 0.7, 0.04 * g, 0.01);
  return 0.26;
};

/** Fire: a rushing breath. */
const fire: CueFn = (s, t, g, r) => {
  noise(s, 'bandpass', t, 0.32, 500, 1700, 0.9, 0.3 * g, 0.03);
  tone(s, 'sawtooth', t, 0.3, 110 * r, 80 * r, 0.1 * g, 0.03);
  return 0.35;
};

/** A shell is lobbed: a hollow "thunk". */
const lob: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.16, 170 * r, 60 * r, 0.4 * g, 0.003);
  noise(s, 'lowpass', t, 0.1, 900, 300, 0.8, 0.14 * g, 0.003);
  return 0.18;
};

/** Medium explosion: shell, splash. */
const blast: CueFn = (s, t, g, r) => {
  noise(s, 'lowpass', t, 0.32, 2400, 250, 0.8, 0.34 * g, 0.002);
  tone(s, 'sine', t, 0.3, 120 * r, 40 * r, 0.42 * g, 0.002);
  return 0.35;
};

/** Big explosion: bang, rumble and a falling "boing". */
const explosion: CueFn = (s, t, g, r) => {
  noise(s, 'lowpass', t, 0.7, 3000, 160, 0.8, 0.46 * g, 0.002);
  tone(s, 'sine', t, 0.6, 110 * r, 32 * r, 0.55 * g, 0.002);
  tone(s, 'triangle', t, 0.3, 260 * r, 70 * r, 0.14 * g, 0.002);
  return 0.75;
};

/** Earthquake of the golem: a long low rumble. */
const quake: CueFn = (s, t, g, r) => {
  noise(s, 'lowpass', t, 0.7, 380, 120, 1.2, 0.5 * g, 0.02);
  tone(s, 'sine', t, 0.7, 62 * r, 38 * r, 0.5 * g, 0.02);
  return 0.75;
};

/** Frost nova: glassy chimes with a blast of air. */
const nova: CueFn = (s, t, g, r) => {
  run(s, 'sine', t, ['E6', 'B6', 'E7'], 0.04, 0.35, 0.1 * g, r);
  noise(s, 'highpass', t, 0.4, 4000, 9000, 0.7, 0.1 * g, 0.01);
  return 0.5;
};

/** Healing: two warm rising chimes. */
const heal: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.3, 784 * r, 784 * r, 0.2 * g, 0.01);
  tone(s, 'sine', t + 0.1, 0.4, 1175 * r, 1175 * r, 0.18 * g, 0.01);
  tone(s, 'triangle', t + 0.1, 0.3, 2350 * r, 2350 * r, 0.04 * g, 0.01);
  return 0.5;
};

/** A unit falls: a comic "poof". */
const death: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.16, 520 * r, 130 * r, 0.3 * g, 0.002);
  noise(s, 'bandpass', t, 0.14, 1500, 500, 0.8, 0.16 * g, 0.002);
  return 0.18;
};

/** Shadow jump: a whoosh up and down, then a soft landing. */
const jump: CueFn = (s, t, g, r) => {
  noise(s, 'bandpass', t, 0.28, 400, 3000, 1.6, 0.2 * g, 0.05);
  tone(s, 'sine', t + 0.22, 0.12, 300 * r, 180 * r, 0.2 * g, 0.004);
  return 0.36;
};

/** A unit is summoned: a small bubbling pop. */
const summon: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.1, 320 * r, 680 * r, 0.24 * g, 0.004);
  tone(s, 'triangle', t + 0.04, 0.08, 640 * r, 960 * r, 0.08 * g, 0.004);
  return 0.14;
};

/** A cloud or puddle appears: a wet bubble. */
const zone: CueFn = (s, t, g, r) => {
  tone(s, 'sine', t, 0.14, 180 * r, 420 * r, 0.26 * g, 0.006);
  tone(s, 'sine', t + 0.09, 0.12, 240 * r, 520 * r, 0.18 * g, 0.006);
  return 0.24;
};

// ---- results -----------------------------------------------------------------------------

/** A life is lost: a falling, wobbling "wah". */
const lifeLost: CueFn = (s, t, g, r) => {
  tone(s, 'triangle', t, 0.5, 440 * r, 190 * r, 0.3 * g, 0.01);
  tone(s, 'sine', t + 0.02, 0.5, 220 * r, 95 * r, 0.2 * g, 0.01);
  return 0.55;
};

const roundWin: CueFn = (s, t, g, r) => {
  run(s, 'triangle', t, ['C5', 'E5', 'G5', 'C6'], 0.09, 0.25, 0.22 * g, r);
  tone(s, 'sawtooth', t + 0.27, 0.45, hz('C5') * r, hz('C5') * r, 0.06 * g, 0.01);
  tone(s, 'sawtooth', t + 0.27, 0.45, hz('G4') * r, hz('G4') * r, 0.05 * g, 0.01);
  return 0.75;
};

const roundLose: CueFn = (s, t, g, r) => {
  run(s, 'triangle', t, ['G4', 'E4', 'D4', 'C4'], 0.16, 0.3, 0.24 * g, r);
  tone(s, 'sine', t + 0.48, 0.5, hz('C3') * r, hz('C3') * r, 0.2 * g, 0.01);
  return 1.0;
};

const roundDraw: CueFn = (s, t, g, r) => {
  tone(s, 'triangle', t, 0.3, hz('E5') * r, hz('E5') * r, 0.2 * g, 0.01);
  tone(s, 'triangle', t + 0.2, 0.4, hz('E5') * r, hz('E5') * r, 0.2 * g, 0.01);
  return 0.6;
};

/** The match is won: a longer fanfare with chords and a cymbal. */
const matchWin: CueFn = (s, t, g, r) => {
  const seq = ['C5', 'C5', 'C5', 'G5', 'E5', 'G5', 'C6'];
  const at = [0, 0.12, 0.24, 0.36, 0.56, 0.72, 0.9];
  for (let i = 0; i < seq.length; i++) {
    const f = hz(seq[i] as string) * r;
    const len = i === seq.length - 1 ? 0.9 : 0.16;
    tone(s, 'triangle', t + (at[i] as number), len, f, f, 0.22 * g, 0.008);
    tone(s, 'square', t + (at[i] as number), len, f, f, 0.04 * g, 0.008);
  }
  for (const n of ['C4', 'E4', 'G4']) {
    tone(s, 'sawtooth', t + 0.9, 0.9, hz(n) * r, hz(n) * r, 0.05 * g, 0.02);
  }
  noise(s, 'highpass', t + 0.9, 0.9, 7000, 5000, 0.6, 0.08 * g, 0.01);
  return 1.85;
};

/** The match is lost: a sad, sagging trombone. */
const matchLose: CueFn = (s, t, g, r) => {
  const seq: readonly [string, number, number][] = [
    ['E4', 0, 0.3],
    ['D4', 0.32, 0.3],
    ['C4', 0.64, 0.3],
    ['A3', 0.96, 0.9],
  ];
  for (const [n, at, len] of seq) {
    const f = hz(n) * r;
    tone(s, 'sawtooth', t + at, len, f, n === 'A3' ? f * 0.82 : f, 0.1 * g, 0.03);
    tone(s, 'triangle', t + at, len, f, n === 'A3' ? f * 0.82 : f, 0.14 * g, 0.03);
  }
  return 1.9;
};

// ---- packs and cards ---------------------------------------------------------------------

/** The pack wobbles: a rattle. */
const packShake: CueFn = (s, t, g, r) => {
  for (let i = 0; i < 6; i++) {
    const at = t + i * 0.075;
    noise(s, 'bandpass', at, 0.05, 1200 + (i % 2) * 700, 900, 2.5, 0.14 * g, 0.002);
    tone(s, 'square', at, 0.04, (260 + (i % 2) * 90) * r, 200 * r, 0.05 * g, 0.002);
  }
  return 0.5;
};

/** The pack bursts open: a rising whoosh and a pop. */
const packOpen: CueFn = (s, t, g, r) => {
  noise(s, 'bandpass', t, 0.25, 500, 4500, 1.2, 0.18 * g, 0.05);
  tone(s, 'sine', t + 0.22, 0.2, 300 * r, 900 * r, 0.4 * g, 0.003);
  noise(s, 'highpass', t + 0.22, 0.35, 5000, 9000, 0.7, 0.1 * g, 0.004);
  return 0.6;
};

/** The reward is shown: a bright run of notes. */
const packReward: CueFn = (s, t, g, r) => {
  run(s, 'triangle', t, ['E5', 'G5', 'B5', 'E6', 'G6'], 0.07, 0.3, 0.2 * g, r);
  tone(s, 'sine', t + 0.3, 0.7, hz('E6') * r, hz('E6') * r, 0.12 * g, 0.01);
  noise(s, 'highpass', t + 0.3, 0.5, 6500, 9500, 0.7, 0.05 * g, 0.01);
  return 1.0;
};

/** A card reaches the next level: a rising scale and a chord. */
const levelUp: CueFn = (s, t, g, r) => {
  run(s, 'triangle', t, ['C5', 'D5', 'E5', 'G5', 'C6'], 0.07, 0.2, 0.2 * g, r);
  for (const n of ['C5', 'E5', 'G5', 'C6']) {
    tone(s, 'triangle', t + 0.38, 0.7, hz(n) * r, hz(n) * r, 0.1 * g, 0.01);
  }
  noise(s, 'highpass', t + 0.38, 0.5, 6000, 9000, 0.7, 0.05 * g, 0.01);
  return 1.1;
};

const ui = { crowd: 0, priority: 1, pitchVar: 0.02, gain: 1 } as const;
const jingle = { gap: 0.3, crowd: 0, priority: 1, pitchVar: 0, gain: 1 } as const;
/** Battle sounds: merged within `gap`, a little louder when many were merged. */
const fight = (gap: number, crowd = 0.6, gain = 1): Omit<CueDef, 'fn'> => ({
  gap,
  crowd,
  priority: 0,
  pitchVar: 0.07,
  gain,
});

export const CUES: Readonly<Record<CueId, CueDef>> = {
  click: { fn: click, gap: 0.05, ...ui },
  preview: { fn: preview, gap: 0.12, ...ui },
  play: { fn: play, gap: 0.08, ...ui },
  special: { fn: special, gap: 0.2, ...ui },
  myTurn: { fn: myTurn, gap: 0.4, ...ui, pitchVar: 0 },
  tick: { fn: tick, gap: 0.3, ...ui, pitchVar: 0 },
  battleStart: { fn: battleStart, gap: 0.5, ...ui, pitchVar: 0 },
  melee: { fn: melee, ...fight(0.06, 0.6, 0.8) },
  arrow: { fn: arrow, ...fight(0.07) },
  gun: { fn: gun, ...fight(0.09) },
  magic: { fn: magic, ...fight(0.08) },
  fire: { fn: fire, ...fight(0.15) },
  lob: { fn: lob, ...fight(0.12) },
  blast: { fn: blast, ...fight(0.1, 0.5, 0.9) },
  explosion: { fn: explosion, ...fight(0.18, 0.3) },
  quake: { fn: quake, ...fight(0.4, 0) },
  nova: { fn: nova, ...fight(0.3, 0) },
  heal: { fn: heal, ...fight(0.12, 0.4, 0.8) },
  death: { fn: death, ...fight(0.07, 0.7, 0.8) },
  jump: { fn: jump, ...fight(0.15, 0.3) },
  summon: { fn: summon, ...fight(0.1, 0.4, 0.8) },
  zone: { fn: zone, ...fight(0.2, 0.2, 0.8) },
  lifeLost: { fn: lifeLost, ...jingle },
  roundWin: { fn: roundWin, ...jingle },
  roundLose: { fn: roundLose, ...jingle },
  roundDraw: { fn: roundDraw, ...jingle },
  matchWin: { fn: matchWin, ...jingle },
  matchLose: { fn: matchLose, ...jingle },
  packShake: { fn: packShake, ...jingle, gap: 0.2 },
  packOpen: { fn: packOpen, ...jingle },
  packReward: { fn: packReward, ...jingle },
  levelUp: { fn: levelUp, ...jingle },
};

export const CUE_IDS = Object.keys(CUES) as CueId[];
