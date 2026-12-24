/** Calls of the online logic: every failure is a value, and none of them can hang for ever. */
import type { ApiAction, ApiRequestOf, ApiResponseOf } from '@rumble-realms/shared';
import { getBackend } from '../backend/index.ts';
import { BackendUnavailableError } from '../backend/types.ts';
import { CALL_TIMEOUT_MS } from './config.ts';
import type { OnlineErrorCode } from './onlineTypes.ts';

export type CallResult<T> = { ok: true; data: T } | { ok: false; code: OnlineErrorCode };

/** Rejects with BackendUnavailableError if `promise` is not settled in time. */
export function inTime<T>(promise: Promise<T>, ms: number = CALL_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new BackendUnavailableError('no answer in time')), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export async function callOnline<A extends ApiAction>(
  action: A,
  request: ApiRequestOf<A>,
): Promise<CallResult<ApiResponseOf<A>>> {
  try {
    const res = await inTime(getBackend().call(action, request));
    if (res.ok) return res;
    const { code } = res.error;
    // Too many calls in this minute: a passing trouble like a lost connection, try again later.
    return { ok: false, code: code === 'rate_limited' ? 'unavailable' : code };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}
