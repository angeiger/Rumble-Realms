/** Test doubles for Web Audio: they record what was created and scheduled. */

export class FakeParam {
  value = 0;
  /** Targets of the exponential and linear ramps, in call order. */
  readonly ramps: number[] = [];
  setValueAtTime(v: number): this {
    this.value = v;
    return this;
  }
  exponentialRampToValueAtTime(v: number): this {
    this.ramps.push(v);
    return this;
  }
  linearRampToValueAtTime(v: number): this {
    this.ramps.push(v);
    return this;
  }
  setTargetAtTime(v: number): this {
    this.value = v;
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

export class FakeNode {
  connected: unknown[] = [];
  disconnected = false;
  connect(node: unknown): unknown {
    this.connected.push(node);
    return node;
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

export class FakeOscillator extends FakeNode {
  type = 'sine';
  readonly frequency = new FakeParam();
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  onended: (() => void) | null = null;
  gainNode: FakeGain | null = null;
  start(t: number): void {
    this.startedAt = t;
  }
  stop(t: number): void {
    this.stoppedAt = t;
  }
  override connect(node: unknown): unknown {
    if (node instanceof FakeGain) this.gainNode = node;
    return super.connect(node);
  }
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam();
}

export class FakeFilter extends FakeNode {
  type = 'lowpass';
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
}

export class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  startedAt: number | null = null;
  offset: number | null = null;
  loopStart = 0;
  loopEnd = 0;
  stoppedAt: number | null = null;
  onended: (() => void) | null = null;
  start(t: number, offset?: number): void {
    this.startedAt = t;
    this.offset = offset ?? null;
  }
  stop(t = 0): void {
    this.stoppedAt = t;
  }
}

export class FakeContext {
  currentTime = 0;
  state: 'suspended' | 'running' | 'interrupted' = 'suspended';
  readonly sampleRate = 8000;
  readonly destination = new FakeNode();
  onstatechange: (() => void) | null = null;
  readonly oscillators: FakeOscillator[] = [];
  readonly sources: FakeBufferSource[] = [];
  readonly gains: FakeGain[] = [];
  readonly filters: FakeFilter[] = [];
  resumeCalls = 0;
  suspendCalls = 0;

  constructor(runningAtStart = false) {
    if (runningAtStart) this.state = 'running';
  }

  private setState(state: FakeContext['state']): void {
    this.state = state;
    this.onstatechange?.();
  }
  resume(): Promise<void> {
    this.resumeCalls++;
    this.setState('running');
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspendCalls++;
    this.setState('suspended');
    return Promise.resolve();
  }
  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createOscillator(): FakeOscillator {
    const o = new FakeOscillator();
    this.oscillators.push(o);
    return o;
  }
  createBufferSource(): FakeBufferSource {
    const s = new FakeBufferSource();
    this.sources.push(s);
    return s;
  }
  createBiquadFilter(): FakeFilter {
    const f = new FakeFilter();
    this.filters.push(f);
    return f;
  }
  createDynamicsCompressor() {
    return Object.assign(new FakeNode(), {
      threshold: new FakeParam(),
      knee: new FakeParam(),
      ratio: new FakeParam(),
      attack: new FakeParam(),
      release: new FakeParam(),
    });
  }
  createWaveShaper() {
    return Object.assign(new FakeNode(), { curve: null as unknown, oversample: 'none' });
  }
  createBuffer(
    _channels: number,
    length: number,
  ): { duration: number; getChannelData: () => Float32Array } {
    const data = new Float32Array(length);
    return { duration: length / this.sampleRate, getChannelData: () => data };
  }

  /** Files handed over for decoding; a file named `broken` fails. */
  readonly decoded: string[] = [];
  decodeAudioData(data: ArrayBuffer): Promise<unknown> {
    const name = new TextDecoder().decode(data);
    if (name === 'broken') return Promise.reject(new Error('cannot decode'));
    this.decoded.push(name);
    return Promise.resolve({ name });
  }

  /** Oscillators and noise sources started so far. */
  get sounds(): number {
    return this.oscillators.length + this.sources.length;
  }
}

/** A context factory for the engine that keeps the contexts it handed out. */
export function fakeFactory(runningAtStart = false): {
  factory: () => AudioContext;
  contexts: FakeContext[];
} {
  const contexts: FakeContext[] = [];
  return {
    contexts,
    factory: () => {
      const c = new FakeContext(runningAtStart);
      contexts.push(c);
      return c as unknown as AudioContext;
    },
  };
}
