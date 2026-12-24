import type { ApiErrorCode, ApiResponse } from '@rumble-realms/shared';
import { t, type MessageKey } from '../i18n/index.ts';

export type UiErrorCode = ApiErrorCode | 'unavailable';

const ERROR_KEYS: Partial<Record<UiErrorCode, MessageKey>> = {
  username_taken: 'error.username_taken',
  username_blocked: 'error.username_blocked',
  username_invalid: 'error.username_invalid',
  username_locked: 'error.username_locked',
  player_not_found: 'error.player_not_found',
  friend_self: 'error.friend_self',
  already_friends: 'error.already_friends',
  request_pending: 'error.request_pending',
  friend_limit: 'error.friend_limit',
  username_missing: 'error.username_missing',
  match_pending: 'error.match_pending',
  opponent_busy: 'error.opponent_busy',
  invite_not_found: 'error.invite_not_found',
  invite_self: 'error.invite_self',
  not_your_turn: 'error.not_your_turn',
  bad_slot: 'error.bad_slot',
  too_early: 'error.too_early',
  match_over: 'error.match_over',
  match_not_found: 'error.match_not_found',
  engine_mismatch: 'error.engine_mismatch',
  rate_limited: 'error.rate_limited',
  unavailable: 'error.unavailable',
};

/** Plain-language text for an error code; unknown codes get the generic text. */
export function errorText(code: UiErrorCode): string {
  return t(ERROR_KEYS[code] ?? 'error.generic');
}

/**
 * The error of an account-store API result as shown to the player, or null on success.
 * The store reports "no connection" as `internal` with the detail `unavailable`.
 */
export function uiErrorOf(res: ApiResponse<unknown>): UiErrorCode | null {
  if (res.ok) return null;
  return res.error.detail === 'unavailable' ? 'unavailable' : res.error.code;
}
