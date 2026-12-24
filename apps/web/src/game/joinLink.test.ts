import { INVITE_LINK_TTL_MS } from '@rumble-realms/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  JOIN_CODE_KEY,
  joinPathCode,
  loadJoinCode,
  saveJoinCode,
  takeJoinCode,
} from './joinLink.ts';

let memory: Map<string, string>;
const replaceState = vi.fn();

beforeEach(() => {
  memory = new Map();
  replaceState.mockClear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
  vi.stubGlobal('history', { replaceState });
});
afterEach(() => vi.unstubAllGlobals());

const at = (pathname: string): void => void vi.stubGlobal('location', { pathname });

describe('join link', () => {
  it('finds the code in the path only', () => {
    expect(joinPathCode('/join/ABCD-EFGH')).toBe('ABCD-EFGH');
    expect(joinPathCode('/join/ABCDEFGH/')).toBe('ABCDEFGH');
    expect(joinPathCode('/join/')).toBeNull();
    expect(joinPathCode('/')).toBeNull();
    expect(joinPathCode('/join/%E0%A4%A')).toBe('%E0%A4%A');
  });

  it('takes a code from the address, cleans the address and remembers the code', () => {
    at('/join/abcd-efgh');
    expect(takeJoinCode()).toEqual({ code: 'ABCDEFGH', invalid: false });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/');
    at('/'); // back from the sign-in
    expect(takeJoinCode()).toEqual({ code: 'ABCDEFGH', invalid: false });
  });

  it('reports a broken link and forgets an older code', () => {
    saveJoinCode('ABCDEFGH');
    at('/join/nope');
    expect(takeJoinCode()).toEqual({ code: null, invalid: true });
    expect(loadJoinCode()).toBeNull();
  });

  it('forgets a code when the invitation has expired', () => {
    vi.useFakeTimers();
    try {
      saveJoinCode('ABCDEFGH');
      vi.advanceTimersByTime(INVITE_LINK_TTL_MS - 1);
      expect(loadJoinCode()).toBe('ABCDEFGH');
      vi.advanceTimersByTime(1);
      expect(loadJoinCode()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('checks what is in the storage and survives a blocked one', () => {
    for (const broken of ['<script>', 'ABCDEFGH', 'ABCDEFGH soon', `<script> ${Date.now()}`]) {
      memory.set(JOIN_CODE_KEY, broken);
      expect(loadJoinCode(), broken).toBeNull();
    }
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    saveJoinCode('ABCDEFGH');
    expect(loadJoinCode()).toBeNull();
  });
});
