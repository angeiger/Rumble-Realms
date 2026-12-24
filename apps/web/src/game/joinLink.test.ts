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
  vi.stubGlobal('sessionStorage', {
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

  it('checks what is in the storage and survives a blocked one', () => {
    memory.set(JOIN_CODE_KEY, '<script>');
    expect(loadJoinCode()).toBeNull();
    vi.stubGlobal('sessionStorage', {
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
