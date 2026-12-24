import { describe, expect, it } from 'vitest';
import { toInvite, toOnlineMatch, toOnlineState } from './onlineMapping.ts';

const SETUP = {
  deck: ['archer', 'knight', 'skeleton', 'healer'],
  levels: { archer: 1, knight: 2, skeleton: 1, healer: 1 },
  upgrades: { archer: 3 },
};

const MATCH_ROW = {
  id: 'm1',
  kind: 'ranked',
  seed: 42,
  engine_version: 5,
  player_a: 'u1',
  player_b: 'u2',
  name_a: 'Anna',
  name_b: 'Ben',
  setup_a: SETUP,
  setup_b: { deck: SETUP.deck, levels: SETUP.levels },
  picks: [0, 2, 1],
  result: 'pending',
  missed_a: 1,
  missed_b: 0,
  deadline_ms: -20,
  draft_ms: -9000,
};

const STATE = { picks: [0, 1], result: 'pending', missed: [0, 1], deadlineMs: 5000, draftMs: -3 };

describe('toOnlineState', () => {
  it('takes a valid message and drops additional fields', () => {
    expect(toOnlineState({ ...STATE, id: 'x' })).toEqual(STATE);
    expect(toOnlineState({ ...STATE, result: 'draw', deadlineMs: null })?.result).toBe('draw');
  });

  it('refuses everything else', () => {
    for (const bad of [
      null,
      'x',
      [],
      {},
      { ...STATE, picks: [3] },
      { ...STATE, picks: [0.5] },
      { ...STATE, picks: new Array(401).fill(0) },
      { ...STATE, result: 'won' },
      { ...STATE, missed: [0] },
      { ...STATE, missed: [0, -1] },
      { ...STATE, deadlineMs: null },
      { ...STATE, deadlineMs: '5' },
      { ...STATE, draftMs: NaN },
    ]) {
      expect(toOnlineState(bad)).toBeNull();
    }
  });
});

describe('toOnlineMatch', () => {
  it('maps a row for both sides', () => {
    const view = toOnlineMatch(MATCH_ROW, 'u1');
    expect(view).toEqual({
      ticket: {
        matchId: 'm1',
        kind: 'ranked',
        seed: 42,
        engineVersion: 5,
        players: [SETUP, { deck: SETUP.deck, levels: SETUP.levels }],
        names: ['Anna', 'Ben'],
        me: 0,
      },
      state: {
        picks: [0, 2, 1],
        result: 'pending',
        missed: [1, 0],
        deadlineMs: -20,
        draftMs: -9000,
      },
    });
    expect(toOnlineMatch(MATCH_ROW, 'u2')?.ticket.me).toBe(1);
  });

  it('refuses a match of others and broken rows', () => {
    expect(toOnlineMatch(MATCH_ROW, 'u3')).toBeNull();
    for (const bad of [
      { kind: 'bot' },
      { seed: -1 },
      { seed: '42' },
      { engine_version: null },
      { name_b: null },
      { setup_a: null },
      { setup_b: { deck: ['archer'], levels: {} } },
      { setup_b: { ...SETUP, levels: { archer: 'x' } } },
      { setup_b: { ...SETUP, upgrades: [1] } },
      { picks: null },
    ]) {
      expect(toOnlineMatch({ ...MATCH_ROW, ...bad }, 'u1')).toBeNull();
    }
  });
});

describe('toInvite', () => {
  const ROW = {
    id: 'i1',
    code: 'ABCDEFGH',
    host_id: 'u1',
    host_name: 'Anna',
    to_id: null,
    to_name: null,
    expires_ms: 1000,
  };

  it('maps links and challenges', () => {
    expect(toInvite(ROW)).toEqual({
      id: 'i1',
      code: 'ABCDEFGH',
      hostId: 'u1',
      hostName: 'Anna',
      toId: null,
      toName: null,
      expiresMs: 1000,
    });
    expect(toInvite({ ...ROW, to_id: 'u2', to_name: 'Ben' })).toMatchObject({
      toId: 'u2',
      toName: 'Ben',
    });
  });

  it('refuses broken rows', () => {
    for (const bad of [{ code: 'x' }, { id: 1 }, { host_name: null }, { expires_ms: null }]) {
      expect(toInvite({ ...ROW, ...bad })).toBeNull();
    }
    expect(toInvite(null)).toBeNull();
  });
});
