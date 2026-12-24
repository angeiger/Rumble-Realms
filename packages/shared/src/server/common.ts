/** What the handlers of all actions share (handlers.ts, online.ts): results and bot matches. */
import { ENGINE_VERSION } from '../../../engine/src/index.ts';
import type { BotLevelId } from '../../../engine/src/index.ts';
import { pickBotProfile } from '../match.ts';
import type {
  ApiAction,
  ApiError,
  ApiErrorCode,
  ApiRequestOf,
  ApiResponse,
  ApiResponseOf,
  MatchOutcome,
  MatchTicket,
  OnlineMatchState,
} from '../protocol.ts';
import type { OnlineMatchRow, OnlineStore } from './onlineStore.ts';
import type { MatchRow, ServerEnv, Store, StoreErrorCode } from './store.ts';

/** The whole data store of the server logic. */
export type ServerStore = Store & OnlineStore;

/** The answer of one action. */
export type ApiResultOf<A extends ApiAction> = ApiResponse<ApiResponseOf<A>>;

/** Signature of the handler of action `A`. `user` is the already authenticated account id. */
export type ActionHandler<A extends ApiAction> = (
  store: ServerStore,
  env: ServerEnv,
  user: string,
  request: ApiRequestOf<A>,
) => Promise<ApiResultOf<A>>;

/**
 * Match seeds have 53 bits (MatchTicket.seed): 21 high bits times 2^32 plus 32 low bits, so
 * two draws of `randInt` cover 0 .. 2^53 - 1 uniformly.
 */
const SEED_HIGH = 2 ** 21;
const SEED_LOW = 2 ** 32;

export const SCORE: Readonly<Record<MatchOutcome, 0 | 0.5 | 1>> = { win: 1, draw: 0.5, loss: 0 };

/** Store codes that exist in the API with the same meaning. */
type SharedCode = Extract<StoreErrorCode, ApiErrorCode>;

export type ApiFailure = { ok: false; error: ApiError };

export function ok<T>(data: T): ApiResponse<T> {
  return { ok: true, data };
}

export function err(code: ApiErrorCode, detail?: string): ApiFailure {
  return detail === undefined
    ? { ok: false, error: { code } }
    : { ok: false, error: { code, detail } };
}

export function noProfile(): ApiFailure {
  return err('unauthorized', 'no profile');
}

/** null if the client runs the server's engine version, else the error to answer. */
export function checkVersion(engineVersion: number): ApiFailure | null {
  if (engineVersion === ENGINE_VERSION) return null;
  return err('engine_mismatch', `client ${engineVersion}, server ${ENGINE_VERSION}`);
}

/** Maps an error of the store (see handlers.ts). */
export function storeFailure(
  action: ApiAction,
  code: StoreErrorCode,
  expected: readonly SharedCode[],
): ApiFailure {
  if (code === 'not_found') return noProfile();
  const hit = expected.find((c) => c === code);
  if (hit !== undefined) return err(hit);
  return err('internal', `${action}: unexpected store error ${code}`);
}

export function newSeed(env: ServerEnv): number {
  return env.randInt(SEED_HIGH) * SEED_LOW + env.randInt(SEED_LOW);
}

/** The ticket of a stored match (also of a `PendingMatchRow` the client read itself). */
export function ticketOfMatch(
  row: Pick<MatchRow, 'id' | 'seed' | 'engine_version' | 'bot_level' | 'bot_profile' | 'setup'>,
): MatchTicket {
  return {
    matchId: row.id,
    seed: row.seed,
    engineVersion: row.engine_version,
    botLevel: row.bot_level,
    botProfile: row.bot_profile,
    player: row.setup,
  };
}

/** The state both players get of a match between humans. */
export function onlineStateOf(row: OnlineMatchRow): OnlineMatchState {
  return {
    picks: [...row.picks],
    result: row.result,
    missed: [row.missed[0], row.missed[1]],
    deadlineMs: row.deadline_ms,
    draftMs: row.draft_ms,
  };
}

/**
 * Creates a bot match with a random profile of this level. If another request created one in
 * between, that one is the player's match now (`resumed`); an open match between humans gives
 * `match_pending`.
 */
export async function startBotMatch(
  store: ServerStore,
  env: ServerEnv,
  action: ApiAction,
  user: string,
  botLevel: BotLevelId,
): Promise<ApiResultOf<'create_match'>> {
  const bot = pickBotProfile(botLevel, env.randInt);
  const r = await store.createMatch(user, botLevel, bot.id, newSeed(env), ENGINE_VERSION);
  if (r.ok) return ok({ ticket: ticketOfMatch(r.value), resumed: false });
  if (r.code === 'match_pending') {
    const current = await store.getPendingMatch(user);
    if (current !== null) return ok({ ticket: ticketOfMatch(current), resumed: true });
    if ((await store.getOpenOnlineMatch(user)) !== null) return err('match_pending');
    return err('internal', `${action}: match_pending, but no pending match`);
  }
  return storeFailure(action, r.code, ['username_missing', 'deck_invalid']);
}
