/**
 * Runs one online match between the screen and the server (SPEC 14.3, D-099): sends own picks,
 * brings in the server's state (Realtime and regular reading), claims expired turns and works
 * out the turn clock. The session itself (onlineSession.ts) knows none of this.
 *
 * Nothing here decides anything: the server's list of picks is the truth. An own pick is
 * "unsent" as long as the screen has it and the server's list does not; that is all the memory
 * sending needs.
 */
import type { Winner } from '@rumble-realms/engine';
import {
  PICK_GRACE_MS,
  PICK_TIME_MS,
  type ApiResponseOf,
  type OnlineMatchState,
  type OnlineTicket,
} from '@rumble-realms/shared';
import type { OnlineBackend, OnlineMatchView } from '../backend/types.ts';
import { MATCH_READ_MS, MATCH_READ_OFFLINE_MS, RETRY_MS, TIMEOUT_MARGIN_MS } from './config.ts';
import { callOnline, inTime, type CallResult } from './onlineCall.ts';
import { matchEndingOf, type MatchEnding } from './matchEnding.ts';
import { createOnlineSessionHandle } from './onlineSession.ts';
import type { OnlineState, TurnClock } from './onlineTypes.ts';
import { isPageVisible, onPageReturn } from './pageEvents.ts';
import { createTimers } from './timers.ts';
import type { OnlineSession } from './types.ts';

export type MatchStatus = Pick<OnlineState, 'clock' | 'connected' | 'missed' | 'ending'>;

export interface OnlineMatch {
  readonly ticket: OnlineTicket;
  readonly session: OnlineSession;
  /** The server has the result: the match can be reported. */
  readonly over: boolean;
  readonly status: MatchStatus;
  /** Gives up; the match then ends like through any other message of the server. */
  forfeit(): Promise<CallResult<ApiResponseOf<'match_forfeit'>>>;
  /** Ends the subscription and all timers. The session stays usable. */
  stop(): void;
}

export interface OnlineMatchOptions {
  online: OnlineBackend;
  /** The match as it was just read. */
  view: OnlineMatchView;
  onStatus: (status: MatchStatus) => void;
  /** Called once, when the server has the result. */
  onOver: () => void;
}

/** The winner on the screen; an abandoned match (nothing booked) has none and shows a draw. */
function winnerOf(result: Exclude<OnlineMatchState['result'], 'pending'>): Winner {
  if (result === 'a_won') return 0;
  return result === 'b_won' ? 1 : 'draw';
}

const now = (): number => performance.now();

function retryDelay(attempt: number): number {
  return RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)] ?? 1000;
}

/** Throws if the ticket does not give a valid match. */
export function startOnlineMatch(options: OnlineMatchOptions): OnlineMatch {
  const { online } = options;
  const { ticket } = options.view;
  const { matchId, me } = ticket;
  const timers = createTimers();

  let state = options.view.state;
  /** When the pick that is due expires on the server, on the scale of performance.now(). */
  let deadlineAt = state.deadlineMs === null ? null : now() + state.deadlineMs;
  let over = false;
  let stopped = false;

  /** null until the channel reports for the first time. */
  let channelUp: boolean | null = null;
  let reached = true;

  let sending = false;
  let sendFailures = 0;
  /** A pick the server refused for good: wait for its own choice instead of sending again. */
  let refusedIndex = -1;
  let claiming = false;
  let claimFailures = 0;
  let reading = false;
  let readAgain = false;

  /** This player asked to give up (their own give-up is the one reason the app knows for sure). */
  let gaveUp = false;
  /** Why the match ended early, once the server has the result; fixed when it is first known. */
  let endingKnown: MatchEnding | null = null;
  let status: MatchStatus = {
    clock: null,
    connected: true,
    missed: { mine: 0, theirs: 0 },
    ending: null,
  };

  const handle = createOnlineSessionHandle({
    ticket,
    picks: state.picks,
    draftMs: state.draftMs,
    onPick: () => void send(),
  });
  const { session } = handle;

  // --- What the screens see -------------------------------------------------------------

  /** The clock runs only while the pick on the screen is the one the server waits for. */
  function clockNow(): TurnClock | null {
    timers.clear('clock');
    const snapshot = session.getSnapshot();
    if (over || stopped || deadlineAt === null || snapshot.turn === null) return null;
    if (session.picks.length !== state.picks.length) return null;
    const endsAt = deadlineAt - PICK_GRACE_MS;
    // Extra time (first pick, or a battle watched at double speed) is not shown: the countdown
    // appears when its PICK_TIME_MS begin.
    const early = endsAt - now() - PICK_TIME_MS;
    if (early > 0) {
      timers.set('clock', Math.ceil(early), publish);
      return null;
    }
    return { mine: snapshot.turn === me, endsAt };
  }

  function publish(): void {
    const clock = clockNow();
    const connected = channelUp !== false && reached;
    const missed = { mine: state.missed[me], theirs: state.missed[me === 0 ? 1 : 0] };
    const ending = endingNow();
    const old = status;
    const sameClock =
      clock?.mine === old.clock?.mine && clock?.endsAt === old.clock?.endsAt ? old.clock : clock;
    if (
      sameClock === old.clock &&
      connected === old.connected &&
      missed.mine === old.missed.mine &&
      missed.theirs === old.missed.theirs &&
      ending === old.ending
    ) {
      return;
    }
    status = { clock: sameClock, connected, missed, ending };
    if (!stopped) options.onStatus(status);
  }

  function endingNow(): MatchEnding | null {
    if (endingKnown !== null || state.result === 'pending') return endingKnown;
    endingKnown = matchEndingOf({ state, me, playedOut: handle.complete, iGaveUp: gaveUp });
    return endingKnown;
  }

  function setReached(value: boolean): void {
    if (reached === value) return;
    reached = value;
    publish();
  }

  // --- The server's state ---------------------------------------------------------------

  function receive(next: OnlineMatchState): void {
    if (stopped || over) return;
    const ended = next.result !== 'pending';
    // Messages can arrive late and twice; the list of picks only grows.
    if (!ended && next.picks.length < state.picks.length) return;
    const measured = next.deadlineMs === null ? null : now() + next.deadlineMs;
    // The same deadline again: a message can only be late, so the earliest value is the best.
    deadlineAt =
      next.picks.length === state.picks.length && measured !== null && deadlineAt !== null
        ? Math.min(measured, deadlineAt)
        : measured;
    if (next.picks.length > state.picks.length) {
      sendFailures = 0;
      claimFailures = 0;
    }
    state = next;
    over = ended;
    session.sync(next.picks);
    if (next.result === 'pending') {
      handle.catchUp(next.draftMs);
      scheduleClaim();
      publish();
      // After a failure the waiting time counts, or two answers would chase each other.
      if (sendFailures === 0) void send();
      return;
    }
    closeNetwork();
    // Played to its end: the last battle is shown first. Otherwise somebody gave up.
    if (handle.complete) handle.catchUp(next.draftMs);
    else session.end(winnerOf(next.result));
    publish();
    options.onOver();
  }

  /** Reads the match now (and once more if asked while reading), then again regularly. */
  async function read(): Promise<void> {
    if (stopped || over) return;
    if (reading) {
      readAgain = true;
      return;
    }
    reading = true;
    timers.clear('read');
    try {
      do {
        readAgain = false;
        const view = await inTime(online.loadMatch(matchId));
        if (stopped || over) return;
        setReached(true);
        if (view !== null) receive(view.state);
      } while (readAgain && !over && !stopped);
    } catch {
      if (!stopped) setReached(false);
    } finally {
      reading = false;
      scheduleRead();
    }
  }

  function scheduleRead(): void {
    if (stopped || over) return;
    const wait = channelUp === true && reached ? MATCH_READ_MS : MATCH_READ_OFFLINE_MS;
    timers.set('read', wait, () => {
      // In the background nobody looks; `onPageReturn` reads at once.
      if (isPageVisible()) void read();
      else scheduleRead();
    });
  }

  // --- Own picks --------------------------------------------------------------------------

  async function send(): Promise<void> {
    if (stopped || over || sending) return;
    const pickIndex = state.picks.length;
    const slot = session.picks[pickIndex];
    if (slot === undefined || pickIndex === refusedIndex) return;
    timers.clear('send');
    sending = true;
    const res = await callOnline('match_pick', { matchId, pickIndex, slot });
    sending = false;
    if (stopped || over) return;
    setReached(res.ok || res.code !== 'unavailable');
    const wait = retryDelay(sendFailures++); // back to 0 as soon as the list has grown
    if (res.ok) {
      receive(res.data.state); // sends the next one, if there is one
    } else if (res.code === 'bad_slot') {
      refusedIndex = pickIndex;
      scheduleClaim();
      await read();
    } else if (res.code !== 'unavailable') {
      // Not the state this app believed in: look before sending again.
      await read();
    }
    if (state.picks.length > pickIndex || refusedIndex === pickIndex) return;
    if (stopped || over) return;
    timers.set('send', wait, () => void send());
  }

  // --- Expired turns ------------------------------------------------------------------------

  function scheduleClaim(): void {
    if (stopped || over || deadlineAt === null) return;
    if (claiming || claimFailures > 0) return; // the running claim or its repetition goes on
    timers.set('claim', deadlineAt - now() + TIMEOUT_MARGIN_MS, () => void claim());
  }

  async function claim(): Promise<void> {
    if (stopped || over || claiming) return;
    const pickIndex = state.picks.length;
    if (session.picks.length > pickIndex && refusedIndex !== pickIndex) {
      // The own pick is on its way; it still counts if it arrives before a claim.
      timers.set('claim', retryDelay(RETRY_MS.length), () => void claim());
      return;
    }
    claiming = true;
    const res = await callOnline('match_timeout', { matchId, pickIndex });
    claiming = false;
    if (stopped || over) return;
    setReached(res.ok || res.code !== 'unavailable');
    const wait = retryDelay(1 + claimFailures++);
    if (res.ok) {
      receive(res.data.state);
    } else if (res.code !== 'unavailable' && res.code !== 'too_early') {
      await read();
    }
    if (stopped || over) return;
    if (state.picks.length > pickIndex) {
      claimFailures = 0;
      scheduleClaim();
    } else {
      timers.set('claim', wait, () => void claim());
    }
  }

  // --- Start and end --------------------------------------------------------------------------

  let unwatch: (() => void) | null = null;
  let unreturn: (() => void) | null = null;
  const unsubscribe = session.subscribe(publish);

  function closeNetwork(): void {
    timers.clearAll();
    unwatch?.();
    unwatch = null;
    unreturn?.();
    unreturn = null;
  }

  function stop(): void {
    if (stopped) return;
    stopped = true;
    closeNetwork();
    unsubscribe();
  }

  const match: OnlineMatch = {
    ticket,
    session,
    get over() {
      return over;
    },
    get status() {
      return status;
    },
    async forfeit() {
      gaveUp = true;
      const res = await callOnline('match_forfeit', { matchId });
      if (stopped) return res;
      if (res.ok) receive(res.data.state);
      else if (res.code !== 'unavailable') await read(); // e.g. closed as outdated
      // Over already while the last battle was still shown: go to the result now.
      if (over && state.result !== 'pending') session.end(winnerOf(state.result));
      return res;
    },
    stop,
  };

  if (state.result !== 'pending') {
    over = true;
    if (!handle.complete) session.end(winnerOf(state.result));
    publish();
  } else {
    unwatch = online.watchMatch(matchId, receive, (up) => {
      if (stopped || over || channelUp === up) return;
      channelUp = up;
      publish();
      if (up) sendFailures = 0;
      // Up: messages sent before the subscription are missing. Down: read faster from now on.
      void read();
    });
    unreturn = onPageReturn(() => {
      sendFailures = 0;
      void read();
    });
    scheduleClaim();
    scheduleRead();
  }
  publish();
  return match;
}
