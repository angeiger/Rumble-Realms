/** Building blocks of all sounds: a tone with an envelope and a burst of filtered noise. */

export interface Synth {
  ctx: BaseAudioContext;
  /** Where the sounds are connected to. */
  out: AudioNode;
  noise: AudioBuffer;
  random: () => number;
}

const FLOOR = 0.0001;

/** A tone sliding from `f0` to `f1` Hz over `dur` seconds, with a fast attack and a decay. */
export function tone(
  s: Synth,
  type: OscillatorType,
  t: number,
  dur: number,
  f0: number,
  f1: number,
  peak: number,
  attack = 0.006,
  dest: AudioNode = s.out,
): void {
  const osc = s.ctx.createOscillator();
  const gain = s.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
  gain.gain.setValueAtTime(FLOOR, t);
  gain.gain.exponentialRampToValueAtTime(Math.max(FLOOR, peak), t + Math.min(attack, dur / 2));
  gain.gain.exponentialRampToValueAtTime(FLOOR, t + dur);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(t);
  osc.stop(t + dur + 0.02);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}

/** Filtered noise whose filter slides from `f0` to `f1` Hz. */
export function noise(
  s: Synth,
  filter: BiquadFilterType,
  t: number,
  dur: number,
  f0: number,
  f1: number,
  q: number,
  peak: number,
  attack = 0.004,
  dest: AudioNode = s.out,
): void {
  const src = s.ctx.createBufferSource();
  const biquad = s.ctx.createBiquadFilter();
  const gain = s.ctx.createGain();
  src.buffer = s.noise;
  src.loop = true;
  biquad.type = filter;
  biquad.Q.value = q;
  biquad.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) biquad.frequency.exponentialRampToValueAtTime(f1, t + dur);
  gain.gain.setValueAtTime(FLOOR, t);
  gain.gain.exponentialRampToValueAtTime(Math.max(FLOOR, peak), t + Math.min(attack, dur / 2));
  gain.gain.exponentialRampToValueAtTime(FLOOR, t + dur);
  src.connect(biquad);
  biquad.connect(gain);
  gain.connect(dest);
  src.start(t, s.random() * 0.9);
  src.stop(t + dur + 0.02);
  src.onended = () => {
    src.disconnect();
    biquad.disconnect();
    gain.disconnect();
  };
}
