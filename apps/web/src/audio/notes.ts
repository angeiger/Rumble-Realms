/** Note names and the tiny pattern language of the music data. */

const SEMITONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C4" is middle C (MIDI 60); "F#5" and "Bb3" work too. */
export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (m === null) throw new Error(`Bad note name: ${name}`);
  const base = SEMITONES[m[1] as string] as number;
  const accidental = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + base + accidental;
}

export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export interface PatternNote {
  /** Step within the bar (16th notes). */
  step: number;
  /** MIDI note; 0 stands for a rest. */
  midi: number;
  len: number;
}

/**
 * One bar of notes: "E5/2 G5/2 r/4 ..." (note or `r` for a rest, `/` and the length in 16th
 * notes). The lengths have to add up to `steps`.
 */
export function parseBar(bar: string, steps = 16): PatternNote[] {
  const out: PatternNote[] = [];
  let cursor = 0;
  for (const token of bar.trim().split(/\s+/)) {
    const [name, lenText] = token.split('/');
    const len = Number(lenText);
    if (name === undefined || !Number.isInteger(len) || len < 1) {
      throw new Error(`Bad token "${token}" in bar "${bar}"`);
    }
    out.push({ step: cursor, midi: name === 'r' ? 0 : noteToMidi(name), len });
    cursor += len;
  }
  if (cursor !== steps) throw new Error(`Bar "${bar}" has ${cursor} steps, not ${steps}`);
  return out;
}
