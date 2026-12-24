/**
 * Helpers of the end-to-end tests against the local Supabase stack: reading and preparing data
 * directly in the database (REST with the secret key, role service_role), and playing a whole
 * bot match through the UI. The keys come from the environment (see serverEnv.ts).
 */
import { expect, type Page } from '@playwright/test';
import { botPickRng, chooseBotPick, createMatch, currentPlayer } from '@rumble-realms/engine';
import { BOT, matchConfigOf, playOnlinePick, type MatchTicket } from '@rumble-realms/shared';
import { ADMIN_KEY, API_URL } from './serverEnv.ts';
import { lives, parseEloLine, stat } from './helpers.ts';

export interface ProfileDb {
  id: string;
  username: string | null;
  elo: number;
  gold: number;
  jokers: number;
  games_played: number;
  highest_arena: number;
}

export interface CardDb {
  card_id: string;
  level: number;
  copies: number;
  unlocked_upgrades: number;
}

export interface PackDb {
  id: string;
  kind: 'match' | 'welcome';
  opened: boolean;
  contents: unknown;
}

export interface FriendshipDb {
  user_id: string;
  friend_id: string;
  status: 'pending' | 'accepted';
}

export interface MatchDb {
  id: string;
  result: string;
  bot_level: string;
}

export interface OnlineMatchDb {
  id: string;
  kind: 'bot' | 'friendly' | 'ranked';
  player_a: string;
  player_b: string | null;
  picks: number[];
  result: string;
  elo_delta_a: number | null;
  elo_delta_b: number | null;
}

async function rest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = ADMIN_KEY ?? '';
  const res = await fetch(`${API_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...init.headers,
    },
  });
  if (!res.ok)
    throw new Error(`REST ${init.method ?? 'GET'} ${path} -> ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

/** The profile row of a user name (waits until it exists: the name is set by the Edge Function). */
export async function profileByName(name: string): Promise<ProfileDb> {
  const cols = 'id,username,elo,gold,jokers,games_played,highest_arena';
  let found: ProfileDb | undefined;
  await expect
    .poll(
      async () => {
        const rows = await rest<ProfileDb[]>(`profiles?select=${cols}&username=eq.${name}`);
        found = rows[0];
        return found !== undefined;
      },
      { message: `profile "${name}" in the database` },
    )
    .toBe(true);
  if (!found) throw new Error('unreachable');
  return found;
}

export async function profileById(id: string): Promise<ProfileDb> {
  const cols = 'id,username,elo,gold,jokers,games_played,highest_arena';
  const row = (await rest<ProfileDb[]>(`profiles?select=${cols}&id=eq.${id}`))[0];
  if (!row) throw new Error(`no profile ${id}`);
  return row;
}

export function cardsOf(id: string): Promise<CardDb[]> {
  return rest<CardDb[]>(
    `player_cards?select=card_id,level,copies,unlocked_upgrades&user_id=eq.${id}&order=card_id`,
  );
}

export async function cardOf(id: string, card: string): Promise<CardDb> {
  const row = (await cardsOf(id)).find((c) => c.card_id === card);
  if (!row) throw new Error(`user ${id} has no card ${card}`);
  return row;
}

export function packsOf(id: string): Promise<PackDb[]> {
  return rest<PackDb[]>(`packs?select=id,kind,opened,contents&user_id=eq.${id}&order=created_at`);
}

export function matchesOf(id: string): Promise<MatchDb[]> {
  return rest<MatchDb[]>(`matches?select=id,result,bot_level&player_a=eq.${id}&order=created_at`);
}

/** The matches between the two players (either side), oldest first. */
export function onlineMatchesOf(a: string, b: string): Promise<OnlineMatchDb[]> {
  const cols = 'id,kind,player_a,player_b,picks,result,elo_delta_a,elo_delta_b';
  const pair = (x: string, y: string): string => `and(player_a.eq.${x},player_b.eq.${y})`;
  return rest<OnlineMatchDb[]>(
    `matches?select=${cols}&or=(${pair(a, b)},${pair(b, a)})&order=created_at`,
  );
}

/** Test preparation only: makes the two players friends directly in the database. */
export async function befriend(a: string, b: string): Promise<void> {
  await rest('friendships', {
    method: 'POST',
    body: JSON.stringify({ user_id: a, friend_id: b, status: 'accepted' }),
  });
}

/** All friendship rows (either direction) that involve the user. */
export function friendshipsOf(id: string): Promise<FriendshipDb[]> {
  return rest<FriendshipDb[]>(
    `friendships?select=user_id,friend_id,status&or=(user_id.eq.${id},friend_id.eq.${id})`,
  );
}

/** Test preparation only: credits gold, jokers and copies of cards directly in the database. */
export async function grant(
  id: string,
  gift: { gold?: number; jokers?: number; elo?: number; copies?: Record<string, number> },
): Promise<void> {
  if (gift.gold !== undefined || gift.jokers !== undefined || gift.elo !== undefined) {
    const body: Record<string, number> = {};
    if (gift.elo !== undefined) body['elo'] = gift.elo;
    if (gift.gold !== undefined) body['gold'] = gift.gold;
    if (gift.jokers !== undefined) body['jokers'] = gift.jokers;
    await rest(`profiles?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  }
  for (const [card, copies] of Object.entries(gift.copies ?? {})) {
    const rows = await rest<CardDb[]>(`player_cards?user_id=eq.${id}&card_id=eq.${card}`, {
      method: 'PATCH',
      body: JSON.stringify({ copies }),
    });
    if (rows.length !== 1) throw new Error(`user ${id} does not own ${card}; cannot set copies`);
  }
}

/**
 * The slot the bot "hard" would play in the place of the human, from the saved match; null if it
 * is not the human's turn there. The server draws the seed, so a match cannot be steered, but
 * against the easy bot this way of playing practically always wins (the first card on offer
 * wins only about three of four matches).
 */
async function strongPick(page: Page): Promise<number | null> {
  const saved = await page.evaluate(() => localStorage.getItem('rr.match.v1'));
  if (saved === null) return null;
  const { ticket, picks } = JSON.parse(saved) as { ticket: MatchTicket; picks: number[] };
  const config = matchConfigOf(ticket);
  if (config === null) throw new Error('bad ticket');
  const match = createMatch(config);
  for (const slot of picks) playOnlinePick(match, slot);
  if (match.phase !== 'draft' || currentPlayer(match) === BOT) return null;
  return chooseBotPick(match, 'hard', botPickRng(ticket.seed, picks.length));
}

/** Plays well (`strongPick`) whenever it is the human's turn, until the result shows. */
export async function playMatchToResult(page: Page): Promise<void> {
  const speed = page.getByTestId('speed-toggle');
  if ((await speed.getAttribute('data-speed')) !== '2') await speed.click();
  await expect(speed).toHaveAttribute('data-speed', '2');
  const result = page.getByTestId('result-title');
  const bar = page.getByTestId('draft-bar');
  while (!(await result.isVisible())) {
    const myTurn = await bar.evaluateAll((els) => els[0]?.getAttribute('data-my-turn') === 'true');
    const slot = myTurn ? await strongPick(page) : null;
    if (slot !== null) {
      const card = page.getByTestId(`offer-card-${slot}`);
      if (await card.isVisible()) await card.click({ timeout: 2_000 }).catch(() => undefined);
    }
    await page.waitForTimeout(150);
  }
}

export interface MatchSummary {
  outcome: 'win' | 'loss' | 'draw';
  delta: number;
  elo: number;
}

/** Reads the result screen once the report to the server is done; checks outcome against lives. */
export async function readResult(page: Page): Promise<MatchSummary> {
  const result = page.getByTestId('result-title');
  const end = await lives(page);
  const outcome = (await result.getAttribute('data-outcome')) as MatchSummary['outcome'];
  if (end.me === 0 && end.opp === 0) expect(outcome).toBe('draw');
  else expect(outcome).toBe(end.me === 0 ? 'loss' : 'win');
  await expect(page.getByTestId('result-report-state')).toHaveAttribute('data-state', 'done', {
    timeout: 30_000,
  });
  const { delta, elo } = parseEloLine((await page.getByTestId('result-elo').textContent()) ?? '');
  return { outcome, delta, elo };
}

/** Menu stat bar against the database row. */
export async function expectStatBarMatchesDb(page: Page, id: string): Promise<ProfileDb> {
  const db = await profileById(id);
  expect(await stat(page, 'elo')).toBe(db.elo);
  expect(await stat(page, 'gold')).toBe(db.gold);
  expect(await stat(page, 'jokers')).toBe(db.jokers);
  return db;
}
