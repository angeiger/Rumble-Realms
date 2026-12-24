/**
 * The code of an invitation link `/join/<code>` (SPEC 8.2). It is kept in sessionStorage until
 * it is used, because the sign-in may leave the page and come back to the start address.
 */
import { normalizeInviteCode } from '@rumble-realms/shared';

export const JOIN_CODE_KEY = 'rr.join.v1';

/** The raw code of a path `/join/<code>`, else null. */
export function joinPathCode(pathname: string): string | null {
  const raw = /^\/join\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (raw === undefined) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function loadJoinCode(): string | null {
  try {
    return normalizeInviteCode(globalThis.sessionStorage?.getItem(JOIN_CODE_KEY) ?? '');
  } catch {
    return null; // storage blocked
  }
}

export function saveJoinCode(code: string | null): void {
  try {
    if (code === null) globalThis.sessionStorage?.removeItem(JOIN_CODE_KEY);
    else globalThis.sessionStorage?.setItem(JOIN_CODE_KEY, code);
  } catch {
    // Storage blocked: the code then only lasts until the page is left.
  }
}

/**
 * At the start of the app: takes the code from the address (and changes the address to `/`, so
 * that reloading does not ask again) or the one kept earlier. `invalid`: the address is a join
 * link, but its code cannot be one.
 */
export function takeJoinCode(): { code: string | null; invalid: boolean } {
  const raw = joinPathCode(globalThis.location?.pathname ?? '');
  if (raw === null) return { code: loadJoinCode(), invalid: false };
  const code = normalizeInviteCode(raw);
  saveJoinCode(code);
  try {
    globalThis.history?.replaceState(null, '', '/');
  } catch {
    // The address stays as it is.
  }
  return { code, invalid: code === null };
}
