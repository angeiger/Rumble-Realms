import { PICK_TIME_MS } from '@rumble-realms/shared';
import { useEffect, useState, type ReactElement } from 'react';
import { playSfx } from '../audio/instance.ts';
import type { TurnClock as TurnClockState } from '../game/onlineTypes.ts';
import { t } from '../i18n/index.ts';

/** The last seconds of a turn look different (SPEC 8.2). */
export const URGENT_SECONDS = 5;

/**
 * `performance.now()`, refreshed every `intervalMs`. The timer lives in the component that
 * calls this hook, so only that small component draws again, not the whole app.
 * `fixed` freezes the value (tests).
 */
export function useNow(intervalMs: number, fixed?: number): number {
  const [now, setNow] = useState(() => fixed ?? performance.now());
  useEffect(() => {
    if (fixed !== undefined) return;
    const id = window.setInterval(() => setNow(performance.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, fixed]);
  return fixed ?? now;
}

/** Whole seconds left, rounded up, never below 0. */
export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/** "m:ss". */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const seconds = total % 60;
  return `${Math.floor(total / 60)}:${seconds < 10 ? '0' : ''}${seconds}`;
}

export interface TurnClockProps {
  clock: TurnClockState;
  opponentName: string;
  /** Only for tests: freezes "now" on the scale of `performance.now()`. */
  now?: number;
}

/** Countdown of the turn that is due, the own one or the opponent's. */
export function TurnClockPill({ clock, opponentName, now }: TurnClockProps): ReactElement {
  const current = useNow(250, now);
  // `current` can be a little older than a new clock: never show more than a full turn.
  const seconds = Math.min(secondsLeft(clock.endsAt, current), PICK_TIME_MS / 1000);
  const urgent = seconds <= URGENT_SECONDS;
  const side = clock.mine ? 'mine' : 'theirs';
  // A tick every second of the last seconds of the own turn.
  useEffect(() => {
    if (urgent && clock.mine && seconds > 0) playSfx('tick');
  }, [urgent, clock.mine, seconds]);
  return (
    <div
      className={`turn-clock turn-clock--${side}${urgent ? ' turn-clock--urgent' : ''}`}
      data-testid="turn-clock"
      data-side={side}
      data-seconds={seconds}
      data-urgent={urgent}
      role="timer"
      aria-live="off"
      aria-label={t(`online.clock.label.${side}`, { seconds, name: opponentName })}
    >
      <span className="turn-clock__who" aria-hidden="true">
        {t(`online.clock.${side}`)}
      </span>
      <span className="turn-clock__time" aria-hidden="true">
        {seconds}
      </span>
    </div>
  );
}
