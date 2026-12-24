/** App state outside React: current screen, the running game session and its report. */
import type { ApiErrorCode, ApiResponseOf, MatchTicket } from '@rumble-realms/shared';
import { create } from 'zustand';
import { currentArena, useAccountStore } from './accountStore.ts';
import { useBotStore } from './botStore.ts';
import { createBotThinker, type BotThinker } from './botThinker.ts';
import { REPORT_RETRIES, REPORT_RETRY_MS } from './config.ts';
import { clearPendingMatch, loadPendingMatch, savePendingMatch } from './pendingMatch.ts';
import { createLocalSession } from './session.ts';
import type { BattleSpeed, GameSession, SessionSnapshot } from './types.ts';

export type Screen = 'menu' | 'battle';
/** Tab of the menu screens (outside the battle). */
export type Tab = 'deck' | 'battle' | 'friends' | 'profile';

export type StartError = ApiErrorCode | 'unavailable';

export interface MatchReport {
  state: 'idle' | 'sending' | 'done' | 'failed';
  /** state 'done': the server's booking. */
  result: ApiResponseOf<'report_match'> | null;
  /** state 'failed'. */
  error: StartError | null;
  /** state 'failed': the server's detail, e.g. the reason of `match_rejected`. */
  detail?: string;
}

export interface GameStore {
  screen: Screen;
  tab: Tab;
  session: GameSession | null;
  snapshot: SessionSnapshot | null;
  /** The session is the practice fight of the tutorial (D-102): nothing is saved or reported. */
  tutorial: boolean;
  /** `create_match` is running. */
  starting: boolean;
  /** The last failure to start a match; cleared by the next start. */
  startError: StartError | null;
  report: MatchReport;
  /**
   * Arena (backdrop) of the match on the screen: fixed when the match opens from the player's Elo
   * at that time, so that the backdrop does not change when the server books the new Elo.
   */
  arena: number;
  /**
   * Asks the server for a ticket and opens the battle. `pending` says what to do with an
   * unfinished match: 'resume' (default) or 'forfeit' (counts as a loss).
   */
  startMatch: (pending?: 'resume' | 'forfeit') => Promise<void>;
  /** Opens the bot match of a ticket that is already there (matchmaking without an opponent). */
  openBotMatch: (ticket: MatchTicket) => void;
  /** Opens a running online match (called by onlineStore.ts only). */
  openOnlineMatch: (match: OnlineScreen) => void;
  /** Opens the practice fight of the tutorial (called by tutorialStore.ts only). */
  openTutorial: (session: GameSession) => void;
  /** Reports the finished match again after it failed (no network). */
  retryReport: () => Promise<void>;
  play: (slot: number) => void;
  setTab: (tab: Tab) => void;
  setSpeed: (speed: BattleSpeed) => void;
  /** Leaves the battle. An unfinished match stays open (on the server and in the browser). */
  backToMenu: () => void;
}

/** An online match as this store sees it; network and clock are behind it (onlineMatch.ts). */
export interface OnlineScreen {
  matchId: string;
  session: GameSession;
  /** Whether the server has the result; only then there is a booking to ask for. */
  isOver: () => boolean;
  /** Calls `run` when the server has the result. */
  onOver: (run: () => void) => void;
  /** The match has left the screen, finished or not. */
  onLeave: () => void;
}

/**
 * The server will never accept this report: the match is over. It may have been booked anyway
 * (`match_rejected` for a broken report counts as a loss, D-084), so the profile is read again.
 */
const FINAL_REJECTIONS: readonly (ApiErrorCode | 'unavailable')[] = [
  'match_rejected',
  'engine_mismatch',
  'match_not_found',
];

/** The server will accept the same report a little later; the app repeats it by itself. */
const RETRY_LATER: readonly StartError[] = ['report_too_early', 'rate_limited'];

const IDLE_REPORT: MatchReport = { state: 'idle', result: null, error: null };

let unsubscribe: (() => void) | null = null;
/** The online match on the screen; null for a bot match. */
let onlineScreen: OnlineScreen | null = null;
/** Belongs to the bot match on the screen, if its bot thinks in a worker. */
let botThinker: BotThinker | null = null;

function detach(): void {
  if (unsubscribe !== null) unsubscribe();
  unsubscribe = null;
  botThinker?.dispose();
  botThinker = null;
  const left = onlineScreen;
  onlineScreen = null;
  left?.onLeave();
}

/** The arena of the player's current Elo; arena 1 while the profile is not loaded. */
function matchArena(): number {
  const player = useAccountStore.getState().player;
  return player === null ? 1 : currentArena(player);
}

/** Maps a failed API response to what the UI distinguishes ("no network" vs. a code). */
function errorOf(error: { code: ApiErrorCode; detail?: string }): StartError {
  return error.detail === 'unavailable' ? 'unavailable' : error.code;
}

export const useGameStore = create<GameStore>()((set, get) => {
  /** Matches whose report is running right now; prevents double reports. */
  const reporting = new Set<string>();
  /** The match of the current session. */
  let currentMatchId: string | null = null;

  async function sendReport(session: GameSession, matchId: string, repeats = 0): Promise<void> {
    if (reporting.has(matchId)) return;
    reporting.add(matchId);
    // The picks of an online match are only on the server; the browser keeps those of a bot match.
    const isBotMatch = onlineScreen?.matchId !== matchId;
    set({ report: { state: 'sending', result: null, error: null } });
    try {
      const res = await useAccountStore.getState().reportMatch(matchId, [...session.picks]);
      if (res.ok) {
        if (isBotMatch) clearPendingMatch();
        if (get().session === session) {
          set({ report: { state: 'done', result: res.data, error: null } });
        }
        return;
      }
      const error = errorOf(res.error);
      if (RETRY_LATER.includes(error) && repeats < REPORT_RETRIES) {
        // The state stays 'sending'. After leaving the match, it can be resumed and reported.
        setTimeout(() => {
          if (get().session === session) void sendReport(session, matchId, repeats + 1);
        }, REPORT_RETRY_MS);
        return;
      }
      if (FINAL_REJECTIONS.includes(error)) {
        if (isBotMatch) clearPendingMatch();
        // Elo, games and the open match changed on the server; a failed call does not reload.
        await useAccountStore.getState().refresh();
      }
      if (get().session === session) {
        const detail = error === 'unavailable' ? undefined : res.error.detail;
        set({
          report: {
            state: 'failed',
            result: null,
            error,
            ...(detail === undefined ? {} : { detail }),
          },
        });
      }
    } finally {
      reporting.delete(matchId);
    }
  }

  /**
   * Puts the session on the screen, copies its snapshots and reports the match once when it is
   * finished (online: when the server knows the result as well). Without a `matchId` it is the
   * practice fight, which nobody hears of.
   */
  function show(session: GameSession, matchId: string | null, online: OnlineScreen | null): void {
    detach();
    currentMatchId = matchId;
    onlineScreen = online;
    let reported = false;
    const reportIfFinished = (): void => {
      if (matchId === null || reported || get().session !== session) return;
      if (session.getSnapshot().phase !== 'finished' || online?.isOver() === false) return;
      reported = true;
      void sendReport(session, matchId);
    };
    unsubscribe = session.subscribe(() => {
      if (get().session !== session) return;
      set({ snapshot: session.getSnapshot() });
      reportIfFinished();
    });
    online?.onOver(reportIfFinished);
    set({
      screen: 'battle',
      session,
      snapshot: session.getSnapshot(),
      tutorial: matchId === null,
      starting: false,
      startError: null,
      report: IDLE_REPORT,
      arena: matchArena(),
    });
    // Resumed into a match that was already over (nothing left to play).
    reportIfFinished();
  }

  /** Opens a bot match with the picks made so far. */
  function openTicket(ticket: MatchTicket, picks: readonly number[]): void {
    savePendingMatch(ticket, picks);
    const thinker = createBotThinker(ticket);
    let session: GameSession;
    try {
      session = createLocalSession({
        ticket,
        playerName: useAccountStore.getState().player?.username ?? '',
        picks,
        onPick: (all) => savePendingMatch(ticket, all),
        thinker,
      });
    } catch {
      thinker?.dispose();
      set({ starting: false, startError: 'internal' });
      return;
    }
    show(session, ticket.matchId, null);
    // Only now: `show` takes the match before off the screen, with its thinker.
    botThinker = thinker;
  }

  return {
    screen: 'menu',
    tab: 'battle',
    session: null,
    snapshot: null,
    tutorial: false,
    starting: false,
    startError: null,
    report: IDLE_REPORT,
    arena: 1,

    async startMatch(pending) {
      if (get().starting || get().report.state === 'sending') return;
      if (onlineScreen !== null) {
        // "Play again" after an online match: the next one is chosen in the menu.
        get().backToMenu();
        return;
      }
      set({ starting: true, startError: null });
      let res: Awaited<ReturnType<ReturnType<typeof useAccountStore.getState>['createMatch']>>;
      try {
        res = await useAccountStore.getState().createMatch(useBotStore.getState().level, pending);
      } catch {
        set({ starting: false, startError: 'unavailable' });
        return;
      }
      if (!res.ok) {
        set({ starting: false, startError: errorOf(res.error) });
        return;
      }
      const { ticket, resumed } = res.data;
      openTicket(ticket, resumed ? (loadPendingMatch(ticket.matchId) ?? []) : []);
    },

    openBotMatch: (ticket) => openTicket(ticket, []),
    openOnlineMatch: (match) => show(match.session, match.matchId, match),
    openTutorial: (session) => show(session, null, null),

    async retryReport() {
      const { session, report } = get();
      if (session === null || currentMatchId === null || report.state !== 'failed') return;
      if (session.getSnapshot().phase !== 'finished') return;
      await sendReport(session, currentMatchId);
    },

    play: (slot) => get().session?.play(slot),
    setTab: (tab) => set({ tab }),
    setSpeed: (speed) => get().session?.setSpeed(speed),
    backToMenu() {
      detach();
      set({
        screen: 'menu',
        tab: 'battle',
        session: null,
        snapshot: null,
        tutorial: false,
        startError: null,
        report: IDLE_REPORT,
      });
    },
  };
});

declare global {
  interface Window {
    /** Development only: the store for scripted browser checks (screenshots, E2E). */
    __rr?: typeof useGameStore;
  }
}

if (import.meta.env.DEV && typeof window !== 'undefined') window.__rr = useGameStore;
