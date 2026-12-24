import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BATTLE_SPEED_STORAGE_KEY,
  BATTLE_SPEEDS,
  DEFAULT_BATTLE_SPEED,
  parseBattleSpeed,
  useBattleSpeed,
} from './battleSpeed.ts';

beforeEach(() => useBattleSpeed.setState({ speed: DEFAULT_BATTLE_SPEED }));

describe('battle speed setting', () => {
  it('knows the speeds of the button in the battle', () => {
    expect(BATTLE_SPEEDS).toEqual([1, 2]);
    expect(DEFAULT_BATTLE_SPEED).toBe(1);
  });

  it('turns anything unknown into normal speed', () => {
    expect(parseBattleSpeed(2)).toBe(2);
    expect(parseBattleSpeed(3)).toBe(1);
    expect(parseBattleSpeed('2')).toBe(1);
    expect(parseBattleSpeed(null)).toBe(1);
    useBattleSpeed.getState().setSpeed(5 as never);
    expect(useBattleSpeed.getState().speed).toBe(1);
  });

  it('is saved in the browser and read again', async () => {
    const memory = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => void memory.set(k, v),
      removeItem: (k: string) => void memory.delete(k),
    });
    useBattleSpeed.getState().setSpeed(2);
    expect(JSON.parse(memory.get(BATTLE_SPEED_STORAGE_KEY) ?? '{}').state).toEqual({ speed: 2 });
    useBattleSpeed.setState({ speed: 1 });
    memory.set(BATTLE_SPEED_STORAGE_KEY, '{"state":{"speed":2},"version":1}');
    await useBattleSpeed.persist.rehydrate();
    expect(useBattleSpeed.getState().speed).toBe(2);
    memory.set(BATTLE_SPEED_STORAGE_KEY, '{"state":{"speed":"fast"},"version":1}');
    await useBattleSpeed.persist.rehydrate();
    expect(useBattleSpeed.getState().speed).toBe(1);
    vi.unstubAllGlobals();
  });
});
