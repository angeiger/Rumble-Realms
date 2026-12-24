/**
 * Pure mapping of everything read about online matches (views `online_matches` and
 * `open_invites`, Realtime messages). All of it is checked; null means "not usable".
 */
import { DECK_SIZE, OFFER_SIZE, type PlayerConfig } from '@rumble-realms/engine';
import {
  MAX_REPORTED_PICKS,
  normalizeInviteCode,
  type InviteInfo,
  type OnlineMatchState,
} from '@rumble-realms/shared';
import type { OnlineMatchView } from './types.ts';

type Fields = Record<string, unknown>;

const RESULTS: readonly unknown[] = ['pending', 'a_won', 'b_won', 'draw', 'abandoned'];

function fieldsOf(value: unknown): Fields | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : null;
}

const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

function isResult(value: unknown): value is OnlineMatchState['result'] {
  return RESULTS.includes(value);
}

function isPicks(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_REPORTED_PICKS &&
    value.every((p) => isCount(p) && p < OFFER_SIZE)
  );
}

/** Shape only: whether cards and levels exist is checked by the engine (`createMatch`). */
function setupOf(value: unknown): PlayerConfig | null {
  const f = fieldsOf(value);
  if (f === null) return null;
  const deck = f['deck'];
  const levels = fieldsOf(f['levels']);
  if (!Array.isArray(deck) || deck.length !== DECK_SIZE || !deck.every(isText)) return null;
  if (levels === null || !Object.values(levels).every(isCount)) return null;
  const setup = { deck: [...deck], levels: { ...levels } } as PlayerConfig;
  if (f['upgrades'] === undefined || f['upgrades'] === null) return setup;
  const upgrades = fieldsOf(f['upgrades']);
  if (upgrades === null || !Object.values(upgrades).every(isCount)) return null;
  return { ...setup, upgrades: { ...upgrades } as NonNullable<PlayerConfig['upgrades']> };
}

/** The message `state` of the channel `match:<id>`. */
export function toOnlineState(value: unknown): OnlineMatchState | null {
  const f = fieldsOf(value);
  if (f === null) return null;
  const { picks, result, missed, deadlineMs, draftMs } = f;
  if (!isPicks(picks) || !isResult(result) || !isTime(draftMs)) return null;
  if (deadlineMs !== null && !isTime(deadlineMs)) return null;
  // A running match without a deadline would never end.
  if (result === 'pending' && deadlineMs === null) return null;
  if (!Array.isArray(missed) || missed.length !== 2) return null;
  const [a, b] = missed as unknown[];
  if (!isCount(a) || !isCount(b)) return null;
  return { picks: [...picks], result, missed: [a, b], deadlineMs, draftMs };
}

/** A row of `online_matches` as `meId` sees it. */
export function toOnlineMatch(value: unknown, meId: string): OnlineMatchView | null {
  const f = fieldsOf(value);
  if (f === null) return null;
  const { id, kind, seed, engine_version: engineVersion, name_a: a, name_b: b } = f;
  const setupA = setupOf(f['setup_a']);
  const setupB = setupOf(f['setup_b']);
  const state = toOnlineState({
    picks: f['picks'],
    result: f['result'],
    missed: [f['missed_a'], f['missed_b']],
    deadlineMs: f['deadline_ms'],
    draftMs: f['draft_ms'],
  });
  const me = f['player_a'] === meId ? 0 : f['player_b'] === meId ? 1 : null;
  if (setupA === null || setupB === null || state === null || me === null) return null;
  if (!isText(id) || (kind !== 'friendly' && kind !== 'ranked')) return null;
  if (!isCount(seed) || !isCount(engineVersion)) return null;
  if (typeof a !== 'string' || typeof b !== 'string') return null;
  return {
    ticket: {
      matchId: id,
      kind,
      seed,
      engineVersion,
      players: [setupA, setupB],
      names: [a, b],
      me,
    },
    state,
  };
}

/** A row of `open_invites`. */
export function toInvite(value: unknown): InviteInfo | null {
  const f = fieldsOf(value);
  if (f === null) return null;
  const { id, code: rawCode, host_id: hostId, host_name: hostName, expires_ms: expiresMs } = f;
  const toId = f['to_id'] ?? null;
  const toName = f['to_name'] ?? null;
  const code = typeof rawCode === 'string' ? normalizeInviteCode(rawCode) : null;
  if (!isText(id) || code === null || !isText(hostId) || typeof hostName !== 'string') return null;
  if (toId !== null && !isText(toId)) return null;
  if (toName !== null && typeof toName !== 'string') return null;
  if (!isTime(expiresMs)) return null;
  return { id, code, hostId, hostName, toId, toName, expiresMs };
}
