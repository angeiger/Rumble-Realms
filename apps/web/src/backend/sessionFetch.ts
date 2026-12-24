/**
 * The auth client deletes the saved session for good as soon as the server refuses to renew an
 * expired token, whatever the reason. A guest loses the account with it. So only a real verdict of
 * the auth server on the session may arrive there as a refusal; everything else (too many requests,
 * a gateway or proxy that says no, a wrong app key) is turned into "server not available", after
 * which the client keeps the session and tries again.
 */
const VERDICT_STATUS = new Set([400, 403, 404, 422]);

function isTokenRenewal(url: string): boolean {
  return url.includes('/auth/v1/token') && url.includes('grant_type=refresh_token');
}

/** The auth server names its reason: `code` (current answers) or `error_code` (older ones). */
async function isVerdict(res: Response): Promise<boolean> {
  if (!VERDICT_STATUS.has(res.status)) return false;
  try {
    const body = (await res.clone().json()) as Record<string, unknown> | null;
    return typeof body?.['code'] === 'string' || typeof body?.['error_code'] === 'string';
  } catch {
    return false;
  }
}

export function createSessionFetch(
  send: typeof fetch = (input, init) => fetch(input, init),
): typeof fetch {
  return async (input, init) => {
    const res = await send(input, init);
    if (res.status < 400 || res.status >= 500) return res;
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!isTokenRenewal(url) || (await isVerdict(res))) return res;
    return new Response(JSON.stringify({ message: `not renewed (HTTP ${res.status})` }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  };
}
