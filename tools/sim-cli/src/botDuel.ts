/**
 * Bot against bot (SPEC 8.1, D-095): two bot levels play whole matches with their own profiles,
 * card levels and upgrades, as in a real bot match. Measures the win share of the first level
 * and the time of every bot decision, plus the time to replay a finished match (what the
 * server does before it recomputes a sampled bot decision, D-084).
 *
 * Every pairing of the profiles is played on both sides in turn. The bots use the stream of
 * a real match (`botPickRng`), so the picks only depend on the seed; the times depend on the
 * clock and the machine.
 */
import {
  BOT_PROFILES,
  botPickRng,
  botProfileConfig,
  chooseBotPick,
  getOffer,
  playMatch,
  replayMatch,
} from '@rumble-realms/engine';
import type {
  BotLevelId,
  BotProfile,
  MatchConfig,
  PlayerConfig,
  PlayerIndex,
} from '@rumble-realms/engine';
import { ci95 } from './deckStats.ts';
import { num, pc, table } from './report.ts';

export function profilesOf(level: BotLevelId): BotProfile[] {
  return BOT_PROFILES.filter((p) => p.level === level);
}

/**
 * Setup of match `i`: profile `i mod a` of the first level against profile `(i div a) mod b`
 * of the second (a, b = number of profiles), the first level on side 0 in the first a * b
 * matches, then on side 1, and so on.
 */
export function duelSetup(
  first: BotLevelId,
  second: BotLevelId,
  i: number,
): { first: BotProfile; second: BotProfile; firstSide: PlayerIndex } {
  const a = profilesOf(first);
  const b = profilesOf(second);
  if (a.length === 0 || b.length === 0) throw new Error('duelSetup: a level has no profile');
  const pairs = a.length * b.length;
  return {
    first: a[i % a.length] as BotProfile,
    second: b[Math.floor(i / a.length) % b.length] as BotProfile,
    firstSide: Math.floor(i / pairs) % 2 === 0 ? 0 : 1,
  };
}

/** Decision times of one level. */
export interface DecisionTimes {
  /** Milliseconds of every decision, in the order they were made. */
  ms: number[];
  /** Round of every decision (same order). */
  rounds: number[];
}

export interface BotDuelResult {
  first: BotLevelId;
  second: BotLevelId;
  matches: number;
  /** Matches won by the first level, drawn, and won by the second. */
  wins: number;
  draws: number;
  losses: number;
  /** Points of the first level per profile id: win 1, draw 0.5, and its number of matches. */
  byProfile: Map<string, { matches: number; points: number }>;
  times: Record<'first' | 'second', DecisionTimes>;
  /** Milliseconds to replay every finished match from its picks. */
  replayMs: number[];
  /** Rounds per match. */
  rounds: number[];
}

export interface BotDuelOptions {
  first: BotLevelId;
  second: BotLevelId;
  matches: number;
  /** Seed of match 0; match i uses seed + i. */
  seed: number;
  /** Clock in milliseconds (default `performance.now`). */
  now?: () => number;
  /** Called after every match (progress output). */
  onMatch?: (index: number, result: BotDuelResult) => void;
}

export function runBotDuel(o: BotDuelOptions): BotDuelResult {
  const now = o.now ?? (() => performance.now());
  const result: BotDuelResult = {
    first: o.first,
    second: o.second,
    matches: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    byProfile: new Map(),
    times: { first: { ms: [], rounds: [] }, second: { ms: [], rounds: [] } },
    replayMs: [],
    rounds: [],
  };
  for (let i = 0; i < o.matches; i++) {
    const setup = duelSetup(o.first, o.second, i);
    const players: [PlayerConfig, PlayerConfig] =
      setup.firstSide === 0
        ? [botProfileConfig(setup.first), botProfileConfig(setup.second)]
        : [botProfileConfig(setup.second), botProfileConfig(setup.first)];
    const cfg: MatchConfig = { seed: o.seed + i, players };
    const end = playMatch(cfg, (s) => {
      const player = getOffer(s).player;
      const own = player === setup.firstSide;
      const level = own ? o.first : o.second;
      const started = now();
      const slot = chooseBotPick(s, level, botPickRng(s.config.seed, s.picks.length));
      const times = result.times[own ? 'first' : 'second'];
      times.ms.push(now() - started);
      times.rounds.push(s.round);
      return slot;
    });
    const replayStart = now();
    replayMatch(cfg, end.picks);
    result.replayMs.push(now() - replayStart);
    result.rounds.push(end.rounds.length);

    const points = end.winner === 'draw' ? 0.5 : end.winner === setup.firstSide ? 1 : 0;
    if (points === 1) result.wins++;
    else if (points === 0) result.losses++;
    else result.draws++;
    const entry = result.byProfile.get(setup.first.id) ?? { matches: 0, points: 0 };
    entry.matches++;
    entry.points += points;
    result.byProfile.set(setup.first.id, entry);
    result.matches++;
    o.onMatch?.(i, result);
  }
  return result;
}

/** Share of the points of the first level (win 1, draw 0.5). */
export function firstShare(r: BotDuelResult): number {
  return r.matches === 0 ? 0 : (r.wins + r.draws / 2) / r.matches;
}

/** Value at quantile `q` (0..1) of `values` (nearest rank); 0 for an empty list. */
export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[rank] as number;
}

/** Largest decision time per round (index 0 = round 1). */
export function maxByRound(t: DecisionTimes): number[] {
  const out: number[] = [];
  t.ms.forEach((ms, i) => {
    const round = (t.rounds[i] as number) - 1;
    while (out.length <= round) out.push(0);
    out[round] = Math.max(out[round] as number, ms);
  });
  return out;
}

// ---------------------------------------------------------------------------
// Markdown section in docs/BALANCE.md
// ---------------------------------------------------------------------------

/** Markers of the bot section in docs/BALANCE.md; `pnpm sim balance` keeps it (see `keepBotSection`). */
export const BOT_SECTION_START = '<!-- bots:start -->';
export const BOT_SECTION_END = '<!-- bots:end -->';

const mean = (values: readonly number[]): number =>
  values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);

function timesRow(level: BotLevelId, t: DecisionTimes): string[] {
  const byRound = maxByRound(t);
  const late = byRound.length === 0 ? 0 : Math.max(...byRound.slice(-2));
  return [
    level,
    String(t.ms.length),
    num(mean(t.ms), 0),
    num(quantile(t.ms, 0.95), 0),
    num(quantile(t.ms, 1), 0),
    `${num(late, 0)} (Runde ${byRound.length - 1} bis ${byRound.length})`,
  ];
}

/** "master R1 245, R2 350 ms": the largest decision time per round. */
function perRound(level: BotLevelId, t: DecisionTimes): string {
  const rounds = maxByRound(t).map((ms, i) => `R${i + 1} ${num(ms, 0)}`);
  return `${level} ${rounds.join(', ')} ms`;
}

/**
 * German Markdown section with the result of a bot duel (win share, decision times, replay
 * times), between BOT_SECTION_START and BOT_SECTION_END. Times are measured on the machine that
 * ran the duel.
 */
export function botDuelMarkdown(r: BotDuelResult, seed: number, engineVersion: number): string {
  const share = firstShare(r);
  const names = new Map(BOT_PROFILES.map((p) => [p.id, p.name]));
  const replayMax = quantile(r.replayMs, 1);
  const firstMax = quantile(r.times.first.ms, 1);
  return [
    BOT_SECTION_START,
    '',
    `## Bot gegen Bot: ${r.first} gegen ${r.second}`,
    '',
    `> Erzeugt mit \`pnpm sim bots --first ${r.first} --second ${r.second} --matches ${r.matches} ` +
      `--seed ${seed} --out docs/BALANCE.md\` (ENGINE_VERSION ${engineVersion}). Jede Stufe spielt ` +
      'mit ihren eigenen Profilen, Kartenleveln und Upgrades wie in einem echten Bot-Match; jede ' +
      'Paarung der Profile auf beiden Seiten. Die Zeiten hängen vom Rechner ab (gemessen in der VM). ' +
      '`pnpm sim balance` lässt diesen Abschnitt stehen.',
    '',
    `**Siegquote ${r.first}:** ${pc(share)} % ± ${pc(ci95(share, r.matches))} % ` +
      `(${r.wins} Siege, ${r.draws} Unentschieden, ${r.losses} Niederlagen in ${r.matches} Matches; ` +
      'Unentschieden zählt halb, ± ist das 95-%-Intervall).',
    '',
    table(
      [`Profil (${r.first})`, 'Matches', 'Siegquote %'],
      [...r.byProfile].map(([id, p]) => [
        names.get(id) ?? id,
        String(p.matches),
        pc(p.points / p.matches),
      ]),
    ),
    '',
    `Runden pro Match: im Mittel ${num(mean(r.rounds))}, höchstens ${Math.max(0, ...r.rounds)}.`,
    '',
    '### Rechenzeit pro Bot-Entscheidung (ms)',
    '',
    table(
      ['Stufe', 'Entscheidungen', 'Mittel', '95 %', 'Max', 'Max späte Runden'],
      [timesRow(r.first, r.times.first), timesRow(r.second, r.times.second)],
    ),
    '',
    `Höchstwert je Runde: ${perRound(r.first, r.times.first)}; ${perRound(r.second, r.times.second)}.`,
    '',
    `Nachspielen eines Matches (Server, D-084): im Mittel ${num(mean(r.replayMs), 0)} ms, ` +
      `höchstens ${num(replayMax, 0)} ms. Nachspielen plus die langsamste Entscheidung von ` +
      `${r.first}: ${num(replayMax + firstMax, 0)} ms.`,
    '',
    BOT_SECTION_END,
    '',
  ].join('\n');
}

/** The bot section of `text` (markers included, with a final newline), or null. */
export function botSection(text: string): string | null {
  const start = text.indexOf(BOT_SECTION_START);
  const end = text.indexOf(BOT_SECTION_END, start);
  if (start < 0 || end < 0) return null;
  return `${text.slice(start, end + BOT_SECTION_END.length)}\n`;
}

/** `text` with its bot section replaced by `section`, or with `section` appended. */
export function withBotSection(text: string, section: string): string {
  const old = botSection(text);
  if (old !== null) return text.replace(old.trimEnd(), section.trimEnd());
  const base = text.length === 0 || text.endsWith('\n') ? text : `${text}\n`;
  return base.length === 0 ? section : `${base}\n${section}`;
}
