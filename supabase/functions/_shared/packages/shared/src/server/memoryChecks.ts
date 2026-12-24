/** Value checks, copies and results shared by the two halves of the MemoryStore. */
import type { PlayerConfig } from '../../../engine/src/index.ts';
import type { StoreErrorCode, StoreResult } from './store.ts';

/** Largest value of a SQL `integer` column or parameter. */
export const INT32_MAX = 2147483647;

export function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function isSeed(value: unknown): value is number {
  return isInt(value, 0, Number.MAX_SAFE_INTEGER);
}

export function isEngineVersion(value: unknown): value is number {
  return isInt(value, 1, INT32_MAX);
}

export function isPicks(value: unknown): value is number[] {
  return Array.isArray(value) && (value as unknown[]).every((p) => isInt(p, 0, INT32_MAX));
}

export function copySetup(s: PlayerConfig): PlayerConfig {
  const copy: PlayerConfig = { deck: [...s.deck], levels: { ...s.levels } };
  if (s.upgrades !== undefined) copy.upgrades = { ...s.upgrades };
  return copy;
}

export function fail<T>(code: StoreErrorCode): StoreResult<T> {
  return { ok: false, code };
}

export function done<T>(value: T): StoreResult<T> {
  return { ok: true, value };
}
