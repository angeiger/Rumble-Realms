/**
 * Speed of the simulation in big battles: `pnpm --filter @rumble-realms/sim-cli bench`.
 *
 * Takes late rounds of random matches (all cards, levels and upgrades), measures single ticks
 * and whole battles, and prints a hash over every state after every tick. The hash must stay the
 * same when the engine is only made faster (SPEC 6.1).
 */
import {
  applyPick,
  botPickRng,
  chooseBotPick,
  cloneState,
  createMatch,
  endRound,
  getOffer,
  hashState,
  nextInt,
  randomConfig,
  seedRng,
  simulateToEnd,
  startBattle,
  stepTick,
  type BattleState,
  type MatchState,
} from '@rumble-realms/engine';

const BATTLES = 24;
const MIN_UNITS = 90;
const REPEATS = 7;

const quantile = (v: number[], q: number): number => {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] as number;
};
const sum = (v: number[]): number => v.reduce((a, b) => a + b, 0);

const battles: BattleState[] = [];
const drafts: MatchState[] = [];
const rng = seedRng(2024, 1);
while (battles.length < BATTLES) {
  const match = createMatch(randomConfig(rng));
  while (match.phase !== 'finished') {
    if (match.phase === 'draft') {
      if (match.battle.units.length >= MIN_UNITS && drafts.length < 6) {
        if (battles.length % 4 === 0) drafts.push(cloneState(match));
      }
      applyPick(match, nextInt(rng, getOffer(match).slots.length));
    } else {
      const field = startBattle(match);
      if (field.units.length >= MIN_UNITS && battles.length < BATTLES) {
        battles.push(cloneState(field));
      }
      simulateToEnd(field);
      endRound(match);
    }
  }
}

// Every state of every tick, as proof that nothing has changed.
let proof = '';
let ticks = 0;
for (const b of battles) {
  const copy = cloneState(b);
  while (copy.result === null) {
    const events: Parameters<typeof stepTick>[1] = [];
    stepTick(copy, events);
    ticks++;
    proof = hashState([proof, copy, events]);
  }
}
const sizes = battles.map((b) => b.units.length);
console.log(
  `${BATTLES} battles, ${Math.min(...sizes)} to ${Math.max(...sizes)} units, ${ticks} ticks`,
);
console.log(`hash of all states and events: ${proof}`);

const total: number[] = [];
/** Best time of each tick over the repeats: free of hiccups of the machine. */
const tickMs: number[] = [];
for (let r = 0; r < REPEATS; r++) {
  let i = 0;
  let all = 0;
  for (const b of battles) {
    const copy = cloneState(b);
    while (copy.result === null) {
      const t0 = performance.now();
      stepTick(copy);
      const ms = performance.now() - t0;
      all += ms;
      tickMs[i] = Math.min(tickMs[i] ?? Infinity, ms);
      i++;
    }
  }
  total.push(all);
}
const us = (ms: number): string => `${(ms * 1000).toFixed(0)} us`;
console.log(
  `tick: mean ${us(sum(tickMs) / tickMs.length)}, p95 ${us(quantile(tickMs, 0.95))}, ` +
    `p99 ${us(quantile(tickMs, 0.99))}, max ${us(quantile(tickMs, 1))}`,
);
console.log(
  `battle: median ${(quantile(total, 0.5) / BATTLES).toFixed(1)} ms, best ${(quantile(total, 0) / BATTLES).toFixed(1)} ms`,
);

for (const level of ['hard', 'master'] as const) {
  const ms: number[] = [];
  let picks = '';
  for (const d of drafts) {
    const runs: number[] = [];
    for (let r = 0; r < 3; r++) {
      const t0 = performance.now();
      const slot = chooseBotPick(d, level, botPickRng(7, d.picks.length));
      runs.push(performance.now() - t0);
      if (r === 0) picks += slot;
    }
    ms.push(quantile(runs, 0));
  }
  console.log(
    `${level}: ${(sum(ms) / ms.length).toFixed(0)} ms per decision, longest ${Math.max(...ms).toFixed(0)} ms, picks ${picks}`,
  );
}
