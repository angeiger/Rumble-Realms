/**
 * The two music loops as notes in code (SPEC 11, D-100). Both melodies are our own.
 * A bar has 16 steps (16th notes); every layer is one string per bar.
 */
import { midiToHz, noteToMidi, parseBar } from './notes.ts';

export type TrackId = 'menu' | 'battle';

interface TrackSource {
  bpm: number;
  /** Loudness of the drums; the menu loop keeps them soft. */
  drumGain: number;
  /** Melody, one string per bar (see `parseBar`). */
  lead: readonly string[];
  /** Bass line, one string per bar. */
  bass: readonly string[];
  /** Chord of every bar as note names; the arpeggio plays them on every 8th note. */
  chords: readonly (readonly [string, string, string])[];
  /** Same drum pattern in every bar: `k` kick, `s` snare, `h` hat, `.` nothing (16 characters). */
  kick: string;
  snare: string;
  hat: string;
}

/** One bar of pumping 8th notes on the root, with a jump up an octave on the off-beats of 2 and 4. */
function pump(root: string, octave: number): string {
  const low = `${root}${octave}/2`;
  const high = `${root}${octave + 1}/2`;
  return `${low} ${low} ${high} ${low} ${low} ${low} ${high} ${low}`;
}

const SOURCES: Record<TrackId, TrackSource> = {
  // Cheerful C major, 104 bpm, 8 bars (about 18 s).
  menu: {
    bpm: 104,
    drumGain: 0.55,
    lead: [
      'E5/2 G5/2 C6/4 B5/2 G5/2 E5/4',
      'A5/3 G5/1 E5/2 C5/2 D5/2 E5/2 r/4',
      'F5/2 A5/2 C6/4 A5/2 F5/2 A5/4',
      'G5/3 F5/1 E5/2 D5/2 G5/4 r/4',
      'E5/2 G5/2 C6/2 E6/2 D6/4 C6/4',
      'C6/3 B5/1 A5/2 E5/2 A5/4 r/4',
      'A5/2 C6/2 F6/4 E6/2 D6/2 C6/4',
      'D6/2 B5/2 G5/2 A5/2 B5/4 r/4',
    ],
    bass: [
      'C2/4 G2/4 C2/4 G2/4',
      'A1/4 E2/4 A1/4 E2/4',
      'F1/4 C2/4 F1/4 C2/4',
      'G1/4 D2/4 G1/4 D2/4',
      'C2/4 G2/4 C2/4 G2/4',
      'A1/4 E2/4 A1/4 E2/4',
      'F1/4 C2/4 F1/4 C2/4',
      'G1/4 D2/4 G1/4 B1/4',
    ],
    chords: [
      ['C4', 'E4', 'G4'],
      ['A3', 'C4', 'E4'],
      ['F3', 'A3', 'C4'],
      ['G3', 'B3', 'D4'],
      ['C4', 'E4', 'G4'],
      ['A3', 'C4', 'E4'],
      ['F3', 'A3', 'C4'],
      ['G3', 'B3', 'D4'],
    ],
    kick: 'k.......k.......',
    snare: '................',
    hat: '..h...h...h...h.',
  },
  // Driving E minor with a major lift at the end, 138 bpm, 8 bars (about 14 s).
  battle: {
    bpm: 138,
    drumGain: 1,
    lead: [
      'E5/2 G5/2 B5/2 G5/2 E5/2 G5/2 B5/4',
      'A5/2 B5/2 E6/4 D6/2 B5/2 G5/4',
      'C6/2 B5/2 G5/2 E5/2 G5/2 C6/2 E6/4',
      'D6/4 A5/2 F#5/2 A5/2 D6/2 F#6/4',
      'E6/2 D6/2 B5/2 G5/2 B5/2 E6/2 G6/4',
      'G6/3 F#6/1 E6/2 D6/2 B5/2 D6/2 G5/4',
      'A5/2 D6/2 F#6/2 A6/2 F#6/4 D6/2 A5/2',
      'B5/2 D#6/2 F#6/2 B6/2 A6/2 F#6/2 D#6/4',
    ],
    bass: [
      pump('E', 2),
      pump('E', 2),
      pump('C', 2),
      pump('D', 2),
      pump('E', 2),
      pump('G', 1),
      pump('D', 2),
      pump('B', 1),
    ],
    chords: [
      ['E4', 'G4', 'B4'],
      ['E4', 'G4', 'B4'],
      ['C4', 'E4', 'G4'],
      ['D4', 'F#4', 'A4'],
      ['E4', 'G4', 'B4'],
      ['G3', 'B3', 'D4'],
      ['D4', 'F#4', 'A4'],
      ['B3', 'D#4', 'F#4'],
    ],
    kick: 'k...k...k...k...',
    snare: '....s.......s...',
    hat: 'h.h.h.h.h.h.h.hh',
  },
};

/** Which chord note the arpeggio plays on the n-th 8th note of a bar. */
const ARP_ORDER = [0, 1, 2, 1, 0, 1, 2, 1] as const;

/** Drum flags per step. */
export const KICK = 1;
export const SNARE = 2;
export const HAT = 4;

export interface CompiledTrack {
  id: TrackId;
  /** Seconds per 16th note. */
  stepSeconds: number;
  /** Steps of the whole loop. */
  loopSteps: number;
  /** MIDI note starting at the step, 0 = none. */
  lead: Int16Array;
  /** Length in steps of the note starting at the step. */
  leadLen: Uint8Array;
  bass: Int16Array;
  bassLen: Uint8Array;
  arp: Int16Array;
  drums: Uint8Array;
  drumGain: number;
  /** Frequencies, so that the scheduler does not compute powers per note. */
  hz: Float32Array;
}

function layer(bars: readonly string[]): { midi: Int16Array; len: Uint8Array } {
  const midi = new Int16Array(bars.length * 16);
  const len = new Uint8Array(bars.length * 16);
  bars.forEach((bar, b) => {
    for (const n of parseBar(bar)) {
      midi[b * 16 + n.step] = n.midi;
      len[b * 16 + n.step] = n.len;
    }
  });
  return { midi, len };
}

function flagsOf(pattern: string, flag: number, drums: Uint8Array, bars: number): void {
  if (pattern.length !== 16) throw new Error(`Drum pattern "${pattern}" needs 16 steps`);
  for (let b = 0; b < bars; b++) {
    for (let s = 0; s < 16; s++) {
      if (pattern[s] !== '.') drums[b * 16 + s] = (drums[b * 16 + s] as number) | flag;
    }
  }
}

export function compileTrack(id: TrackId, source: TrackSource = SOURCES[id]): CompiledTrack {
  const bars = source.lead.length;
  if (source.bass.length !== bars || source.chords.length !== bars) {
    throw new Error(`Track ${id}: layers differ in length`);
  }
  const lead = layer(source.lead);
  const bass = layer(source.bass);
  const arp = new Int16Array(bars * 16);
  source.chords.forEach((chord, b) => {
    ARP_ORDER.forEach((index, i) => {
      arp[b * 16 + i * 2] = noteToMidi(chord[index] as string);
    });
  });
  const drums = new Uint8Array(bars * 16);
  flagsOf(source.kick, KICK, drums, bars);
  flagsOf(source.snare, SNARE, drums, bars);
  flagsOf(source.hat, HAT, drums, bars);
  const hz = new Float32Array(128);
  for (let m = 1; m < 128; m++) hz[m] = midiToHz(m);
  return {
    id,
    stepSeconds: 60 / source.bpm / 4,
    loopSteps: bars * 16,
    lead: lead.midi,
    leadLen: lead.len,
    bass: bass.midi,
    bassLen: bass.len,
    arp,
    drums,
    drumGain: source.drumGain,
    hz,
  };
}

const compiled = new Map<TrackId, CompiledTrack>();

/** The compiled loop (built on first use). */
export function getTrack(id: TrackId): CompiledTrack {
  let track = compiled.get(id);
  if (track === undefined) {
    track = compileTrack(id);
    compiled.set(id, track);
  }
  return track;
}

export const TRACK_IDS: readonly TrackId[] = ['menu', 'battle'];

/** Only for tests: the sources. */
export function trackSource(id: TrackId): TrackSource {
  return SOURCES[id];
}
