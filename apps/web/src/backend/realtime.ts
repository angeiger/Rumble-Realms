/**
 * Private Realtime channels (D-099): the database sends, the client only listens.
 *
 * supabase-js hands out ONE channel object per topic and keeps it until the server has
 * confirmed the leave. A new subscription to a topic therefore waits for the end of the old one.
 */
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

/** A channel closed by the server is opened again after this time. */
export const REOPEN_MS = 3000;

export interface ListenOptions {
  topic: string;
  /** Receives the unchecked payload of every message with one of these events. */
  events: Record<string, (payload: unknown) => void>;
  onStatus?: ((connected: boolean) => void) | undefined;
}

export type Listen = (options: ListenOptions) => () => void;

export function createListener(supabase: SupabaseClient): Listen {
  const leaving = new Map<string, Promise<unknown>>();

  function leave(topic: string, channel: RealtimeChannel): void {
    const done = supabase
      .removeChannel(channel)
      .catch(() => undefined)
      .then(() => {
        if (leaving.get(topic) === done) leaving.delete(topic);
      });
    leaving.set(topic, done);
  }

  return ({ topic, events, onStatus }) => {
    let stopped = false;
    let channel: RealtimeChannel | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function reopen(): void {
      clearTimeout(timer);
      timer = setTimeout(open, REOPEN_MS);
    }

    async function subscribe(): Promise<void> {
      await leaving.get(topic);
      // The token of the session as it is now; supabase-js passes on later renewals.
      await supabase.realtime.setAuth();
      if (stopped) return;
      const mine = supabase.channel(topic, { config: { private: true } });
      channel = mine;
      for (const [event, run] of Object.entries(events)) {
        mine.on('broadcast', { event }, (message) => {
          if (!stopped) run((message as { payload?: unknown }).payload);
        });
      }
      mine.subscribe((status) => {
        if (stopped || channel !== mine) return;
        onStatus?.(status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED') return;
        if (status === 'CLOSED') {
          channel = null;
          leave(topic, mine);
          reopen();
        } else {
          // The client joins again by itself; after a long sleep it needs a fresh token for it.
          supabase.realtime.setAuth().catch(() => undefined);
        }
      });
    }

    function open(): void {
      subscribe().catch(() => {
        if (stopped) return;
        onStatus?.(false);
        reopen();
      });
    }

    open();
    return () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      if (channel !== null) leave(topic, channel);
      channel = null;
    };
  };
}
