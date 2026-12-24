/**
 * Measures the battle renderer (harness /?harness=perf) in headless Chromium:
 *
 *   node scripts/perf-render.mjs [out.json]        table of all scenarios
 *   node scripts/perf-render.mjs --shots <dir>     screenshots of all arenas at fixed ticks
 *   node scripts/perf-render.mjs --profile <file>  CPU profile (open it in Chrome DevTools)
 *   node scripts/perf-render.mjs --alloc           where memory is allocated
 *
 * Options: --runs <n> (5), --seeds 1,2, --frames <n> (600), --units 100,180, --throttle 1,4,
 * --audio, --arena <n> (1). Starts its own Vite server on port 5184. Needs a quiet machine.
 * The VM has no GPU: draw calls are counted but not executed, so the times are JavaScript only.
 */
/* global window -- in functions that run in the page */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const PORT = 5184;
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const numbers = (name, fallback) => option(name, fallback).split(',').map(Number);

const RUNS = Number(option('runs', '5'));
const FRAMES = Number(option('frames', '600'));
const UNITS = numbers('units', '100,180');
const THROTTLE = numbers('throttle', '1,4');
const SEEDS = numbers('seeds', '1,2');
const ARENA = Number(option('arena', '1'));
const PARTS = ['total', 'sim', 'views', 'effects', 'render', 'other'];

const quantile = (values, q) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const median = (values) => quantile(values, 0.5);
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;

const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  // Not strict: a copy of the project with linked packages can be measured, too.
  server: { port: PORT, strictPort: true, fs: { strict: false } },
  logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({
  args: ['--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required'],
});

async function open(query) {
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://127.0.0.1:${PORT}/?harness=perf&${query}`);
  await page.waitForFunction(() => window.__perf?.ready === true, undefined, { timeout: 60_000 });
  return { context, page, cdp: await context.newCDPSession(page) };
}

async function measure(units, seed, rate) {
  const audio = flag('audio') ? '&audio=1' : '';
  const { context, page, cdp } = await open(
    `gl=0&units=${units}&seed=${seed}&arena=${ARENA}${audio}`,
  );
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const result = await page.evaluate((n) => window.__perf.run(n), FRAMES);
  await context.close();
  return result;
}

/**
 * The frames of all runs of one seed are identical, so the median over the runs is taken per
 * frame first: that removes hiccups of the machine, but keeps the frames that are slow every
 * time.
 */
function combine(results) {
  return results[0].frames.map((first, i) => {
    const frame = { ...first };
    for (const part of PARTS) frame[part] = median(results.map((r) => r.frames[i][part]));
    return frame;
  });
}

async function table() {
  const rows = [];
  for (const units of UNITS) {
    for (const rate of THROTTLE) {
      const frames = [];
      const results = [];
      for (const seed of SEEDS) {
        const runs = [];
        for (let run = 0; run < RUNS; run++) runs.push(await measure(units, seed, rate));
        frames.push(...combine(runs));
        results.push(...runs);
      }
      const all = (key) => frames.map((f) => f[key]);
      const row = { units, throttle: rate };
      for (const part of PARTS) {
        const v = all(part);
        row[part] = {
          mean: mean(v),
          p95: quantile(v, 0.95),
          p99: quantile(v, 0.99),
          max: Math.max(...v),
        };
      }
      row.over16 = frames.filter((f) => f.total > 16.7).length / frames.length;
      row.drawCalls = mean(all('drawCalls'));
      row.drawCallsMax = Math.max(...all('drawCalls'));
      row.textures = Math.max(...all('textures'));
      row.unitsMean = mean(all('units'));
      for (const key of [
        'displayObjects',
        'visibleObjects',
        'allocKbPerFrame',
        'collections',
        'heapMb',
        'setupMs',
      ])
        row[key] = median(results.map((r) => r[key]));
      rows.push(row);
      const ms = (p) => PARTS.map((k) => row[k][p].toFixed(2).padStart(8)).join('');
      console.log(
        `\n${units} units (mean ${row.unitsMean.toFixed(0)}), CPU 1/${rate}, ms per frame`,
      );
      console.log(`        ${PARTS.map((k) => k.padStart(8)).join('')}`);
      for (const p of ['mean', 'p95', 'p99', 'max']) console.log(`  ${p.padEnd(6)}${ms(p)}`);
      console.log(
        `  frames over 16.7 ms: ${(row.over16 * 100).toFixed(1)} %, ` +
          `draw calls ${row.drawCalls.toFixed(0)} (max ${row.drawCallsMax}), ` +
          `textures ${row.textures}, objects ${row.displayObjects}, ` +
          `alloc ${row.allocKbPerFrame.toFixed(1)} KB/frame, GCs ${row.collections}, ` +
          `heap ${row.heapMb.toFixed(1)} MB, setup ${row.setupMs.toFixed(0)} ms`,
      );
    }
  }
  const out = args[0]?.endsWith('.json') ? args[0] : null;
  if (out !== null) writeFileSync(out, JSON.stringify(rows, null, 2));
}

async function shots(dir) {
  mkdirSync(dir, { recursive: true });
  for (let arena = 1; arena <= 5; arena++) {
    const { context, page } = await open(`units=${UNITS[0]}&seed=${arena}&arena=${arena}`);
    for (const tick of [6, 60, 140, 240]) {
      const url = await page.evaluate((t) => window.__perf.shot(t), tick);
      writeFileSync(
        `${dir}/arena${arena}-tick${tick}.png`,
        Buffer.from(url.split(',')[1], 'base64'),
      );
    }
    await context.close();
    console.log(`arena ${arena} done`);
  }
}

async function profile(file) {
  const { context, page, cdp } = await open(`gl=0&units=${UNITS.at(-1)}&seed=1&arena=${ARENA}`);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  await page.evaluate((n) => window.__perf.run(n), FRAMES);
  const { profile: data } = await cdp.send('Profiler.stop');
  writeFileSync(file, JSON.stringify(data));
  // Self time per function, the biggest first.
  const self = new Map();
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  data.samples.forEach((id, i) => {
    const f = byId.get(id).callFrame;
    const key = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + data.timeDeltas[i] / 1000);
  });
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  for (const [key, ms] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 45))
    console.log(
      `${ms.toFixed(1).padStart(8)} ms ${((ms / total) * 100).toFixed(1).padStart(5)} %  ${key}`,
    );
  await context.close();
}

async function alloc() {
  const { context, page, cdp } = await open(`gl=0&units=${UNITS.at(-1)}&seed=1&arena=${ARENA}`);
  await page.evaluate(() => window.__perf.run(60));
  await cdp.send('HeapProfiler.startSampling', {
    samplingInterval: 2048,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  await page.evaluate((n) => window.__perf.run(n), FRAMES);
  const { profile: data } = await cdp.send('HeapProfiler.stopSampling');
  const self = new Map();
  const walk = (n) => {
    const f = n.callFrame;
    const key = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + n.selfSize);
    n.children.forEach(walk);
  };
  walk(data.head);
  const kb = (n) => (n / 1024 / FRAMES).toFixed(2).padStart(8);
  console.log(`${kb([...self.values()].reduce((a, b) => a + b, 0))} KB per frame in all`);
  for (const [key, size] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25))
    console.log(`${kb(size)} KB  ${key}`);
  await context.close();
}

try {
  if (flag('shots')) await shots(option('shots'));
  else if (flag('profile')) await profile(option('profile'));
  else if (flag('alloc')) await alloc();
  else await table();
} finally {
  await browser.close();
  await server.close();
}
