import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { battle, collectErrors, enterGame } from './helpers.ts';

interface MusicFile {
  file: string;
  seconds: number;
  start?: number;
}
const FILES = JSON.parse(
  readFileSync(new URL('../src/audio/music.json', import.meta.url), 'utf8'),
) as Record<string, MusicFile>;

interface Heard {
  length: number;
  loopStart: number;
  loopEnd: number;
  loudness: number;
}

/** Listens to every loop the page starts: an analyser hangs on each looping source. */
async function listen(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const loops: { source: AudioBufferSourceNode; ear: AnalyserNode; ended: boolean }[] = [];
    (globalThis as unknown as { loops: typeof loops }).loops = loops;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args) {
      if (this.loop && (this.buffer?.duration ?? 0) > 60) {
        const ear = this.context.createAnalyser();
        ear.fftSize = 32768;
        this.connect(ear);
        const loop = { source: this, ear, ended: false };
        this.addEventListener('ended', () => (loop.ended = true));
        loops.push(loop);
      }
      return start.apply(this, args as [number, number]);
    };
  });
}

function playing(page: Page): Promise<Heard[]> {
  return page.evaluate(() => {
    const { loops } = globalThis as unknown as {
      loops: { source: AudioBufferSourceNode; ear: AnalyserNode; ended: boolean }[];
    };
    return loops
      .filter((l) => !l.ended)
      .map(({ source, ear }) => {
        const data = new Float32Array(ear.fftSize);
        ear.getFloatTimeDomainData(data);
        return {
          length: source.buffer?.duration ?? 0,
          loopStart: source.loopStart,
          loopEnd: source.loopEnd,
          loudness: Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length),
        };
      });
  });
}

const loopLength = (h: Heard[]): number[] =>
  h.map((l) => Math.round((l.loopEnd - l.loopStart) * 100) / 100);

test('Musik: Menü und Kampf laden erst nach dem Start und klingen in Schleife', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/assets/music/')) requests.push(r.url());
  });
  await listen(page);
  await page.goto('/');
  await expect(page.getByTestId('welcome-screen')).toBeVisible();
  expect(requests).toEqual([]);

  await enterGame(page);
  await expect.poll(async () => loopLength(await playing(page))).toEqual([105]);
  await expect.poll(async () => (await playing(page))[0]?.loudness ?? 0).toBeGreaterThan(0.001);

  await page.getByTestId('play-button').click();
  await expect(battle(page)).toBeVisible();
  // The menu music fades out and lets go of its memory, only the battle loop is left.
  await expect.poll(async () => loopLength(await playing(page))).toEqual([93.33]);
  await expect.poll(async () => (await playing(page))[0]?.loudness ?? 0).toBeGreaterThan(0.001);
  expect(errors).toEqual([]);
});

test('Musik: Schleifen haben keine Naht', async ({ page }) => {
  await page.goto('/');
  for (const id of ['menu', 'battle', 'final']) {
    const { file, seconds, start = 0 } = FILES[id] as MusicFile;
    const result = await page.evaluate(
      async ([url, from, length]) => {
        const data = await (await fetch(url)).arrayBuffer();
        // Decoded at the usual rate of phones, played over the end of the loop, once with the
        // jump and once simply going on in the file: both have to be the same.
        const rate = 48000;
        const buffer = await new OfflineAudioContext(2, 1, rate).decodeAudioData(data);
        const render = async (loop: boolean): Promise<Float32Array> => {
          const ctx = new OfflineAudioContext(1, 0.3 * rate, rate);
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = loop;
          source.loopStart = from;
          source.loopEnd = from + length;
          source.connect(ctx.destination);
          source.start(0, from + length - 0.15);
          return (await ctx.startRendering()).getChannelData(0);
        };
        const [jump, straight] = [await render(true), await render(false)];
        const power = (x: Float32Array): number => x.reduce((sum, v) => sum + v * v, 0) / x.length;
        return {
          duration: buffer.duration,
          signal: power(straight),
          error: power(jump.map((v, i) => v - (straight[i] as number))),
        };
      },
      [`/assets/music/${file}`, start, seconds] as const,
    );
    expect(result.duration, id).toBeGreaterThan(start + seconds + 0.15);
    expect(result.signal, id).toBeGreaterThan(1e-6);
    // The small rest is the encoder, which does not treat both places exactly alike.
    expect(10 * Math.log10(result.error / result.signal), id).toBeLessThan(-12);
  }
});
