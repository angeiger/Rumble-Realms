import { MISSED_PICKS_LIMIT, type OnlineMatchState } from '@rumble-realms/shared';
import { describe, expect, it } from 'vitest';
import { matchEndingOf } from './matchEnding.ts';

function ending(
  result: OnlineMatchState['result'],
  over: { missed?: [number, number]; me?: 0 | 1; playedOut?: boolean; iGaveUp?: boolean } = {},
) {
  return matchEndingOf({
    state: { result, missed: over.missed ?? [0, 0] },
    me: over.me ?? 0,
    playedOut: over.playedOut ?? false,
    iGaveUp: over.iGaveUp ?? false,
  });
}

describe('matchEndingOf', () => {
  it('has no reason while the match runs or when it was played out', () => {
    expect(ending('pending')).toBeNull();
    expect(ending('a_won', { playedOut: true })).toBeNull();
    expect(ending('draw', { playedOut: true })).toBeNull();
  });

  it('claims giving up only for the own tap', () => {
    // Player 0 lost (b_won) and tapped give up.
    expect(ending('b_won', { iGaveUp: true })).toEqual({ reason: 'gaveUp', who: 'me' });
    // The opponent left: the app cannot tell give-up from absence.
    expect(ending('a_won', { iGaveUp: false })).toEqual({ reason: 'early', who: 'opponent' });
    // Tapped, but the other side lost: the tap is not the reason.
    expect(ending('a_won', { iGaveUp: true })).toEqual({ reason: 'early', who: 'opponent' });
  });

  it('knows missed turns when the limit is reached', () => {
    const mine: [number, number] = [MISSED_PICKS_LIMIT, 0];
    const theirs: [number, number] = [0, MISSED_PICKS_LIMIT];
    expect(ending('b_won', { missed: mine })).toEqual({ reason: 'missed', who: 'me' });
    expect(ending('a_won', { missed: theirs })).toEqual({ reason: 'missed', who: 'opponent' });
    // From the point of view of player 1 the sides swap.
    expect(ending('b_won', { missed: mine, me: 1 })).toEqual({ reason: 'missed', who: 'opponent' });
    // Missing the limit by one is not a reason.
    expect(ending('b_won', { missed: [MISSED_PICKS_LIMIT - 1, 0] })).toEqual({
      reason: 'early',
      who: 'me',
    });
  });

  it('missed turns beat the own give-up tap', () => {
    expect(ending('b_won', { missed: [MISSED_PICKS_LIMIT, 0], iGaveUp: true })?.reason).toBe(
      'missed',
    );
  });

  it('handles draws and dropped matches without a side', () => {
    expect(ending('draw')).toEqual({ reason: 'early', who: null });
    expect(ending('abandoned')).toEqual({ reason: 'abandoned', who: null });
    expect(ending('abandoned', { playedOut: true })).toEqual({ reason: 'abandoned', who: null });
  });
});
