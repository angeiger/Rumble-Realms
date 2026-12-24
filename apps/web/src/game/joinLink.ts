/**
 * The code of an invitation link `/join/<code>` (SPEC 8.2). It is kept in localStorage until it
 * is used or expired, because the sign-in may leave the page and come back to the start address,
 * with a magic link even in a new tab.
 */
import { INVITE_LINK_TTL_MS, normalizeInviteCode } from '@rumble-realms/shared';
import { safeStorage } from './safeStorage.ts';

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

/**
 * The code kept earlier, unless it is so old that the invitation has expired on the server anyway
 * (a link lives for INVITE_LINK_TTL_MS).
 */
export function loadJoinCode(): string | null {
  const [code, savedAt] = String(safeStorage.getItem(JOIN_CODE_KEY) ?? '').split(' ');
  const age = Date.now() - Number(savedAt);
  if (code === undefined || !(age >= 0 && age < INVITE_LINK_TTL_MS)) return null;
  return normalizeInviteCode(code);
}

/** With blocked storage the code only lasts until the page is left. */
export function saveJoinCode(code: string | null): void {
  if (code === null) safeStorage.removeItem(JOIN_CODE_KEY);
  else safeStorage.setItem(JOIN_CODE_KEY, `${code} ${Date.now()}`);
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
