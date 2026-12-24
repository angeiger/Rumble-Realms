import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createListener, REOPEN_MS } from './realtime.ts';

type Status = 'SUBSCRIBED' | 'CLOSED' | 'CHANNEL_ERROR' | 'TIMED_OUT';

class FakeChannel {
  handlers = new Map<string, (message: unknown) => void>();
  report: (status: Status) => void = () => undefined;
  topic: string;
  options: unknown;
  constructor(topic: string, options: unknown) {
    this.topic = topic;
    this.options = options;
  }
  on(_type: string, filter: { event: string }, run: (message: unknown) => void): this {
    this.handlers.set(filter.event, run);
    return this;
  }
  subscribe(report: (status: Status) => void): this {
    this.report = report;
    return this;
  }
}

let channels: FakeChannel[];
let leave: (() => void)[];
let setAuth: ReturnType<typeof vi.fn<() => Promise<void>>>;
let client: SupabaseClient;

beforeEach(() => {
  vi.useFakeTimers();
  channels = [];
  leave = [];
  setAuth = vi.fn(async () => undefined);
  client = {
    realtime: { setAuth },
    channel(topic: string, options: unknown) {
      const channel = new FakeChannel(topic, options);
      channels.push(channel);
      return channel;
    },
    removeChannel: () => new Promise<string>((done) => leave.push(() => done('ok'))),
  } as unknown as SupabaseClient;
});

afterEach(() => {
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

describe('private channels', () => {
  it('joins with the current token and passes payloads on until it is stopped', async () => {
    const run = vi.fn();
    const onStatus = vi.fn();
    const stop = createListener(client)({ topic: 'match:1', events: { state: run }, onStatus });
    expect(channels).toHaveLength(0);
    await settle();
    expect(setAuth).toHaveBeenCalledTimes(1);
    expect(channels[0]).toMatchObject({
      topic: 'match:1',
      options: { config: { private: true } },
    });
    channels[0]?.report('SUBSCRIBED');
    channels[0]?.handlers.get('state')?.({ type: 'broadcast', event: 'state', payload: { a: 1 } });
    expect(run).toHaveBeenCalledWith({ a: 1 });
    stop();
    stop();
    expect(leave).toHaveLength(1);
    channels[0]?.handlers.get('state')?.({ payload: { a: 2 } });
    channels[0]?.report('CLOSED');
    expect(run).toHaveBeenCalledTimes(1);
    expect(onStatus.mock.calls).toEqual([[true]]);
  });

  it('a new subscription waits until the old channel of the topic is gone', async () => {
    const listen = createListener(client);
    const first = listen({ topic: 'user:1', events: {} });
    await settle();
    first();
    const second = listen({ topic: 'user:1', events: {} });
    const other = listen({ topic: 'user:2', events: {} });
    await settle();
    expect(channels.map((c) => c.topic)).toEqual(['user:1', 'user:2']);
    leave[0]?.();
    await settle();
    expect(channels.map((c) => c.topic)).toEqual(['user:1', 'user:2', 'user:1']);
    second();
    other();
  });

  it('stopped before it was opened: no channel at all', async () => {
    createListener(client)({ topic: 'match:1', events: {} })();
    await settle();
    expect(channels).toHaveLength(0);
  });

  it('refreshes the token after an error and opens a closed channel again', async () => {
    const onStatus = vi.fn();
    const stop = createListener(client)({ topic: 'match:1', events: {}, onStatus });
    await settle();
    channels[0]?.report('CHANNEL_ERROR');
    expect(setAuth).toHaveBeenCalledTimes(2);
    expect(onStatus).toHaveBeenLastCalledWith(false);
    channels[0]?.report('CLOSED');
    leave[0]?.();
    await vi.advanceTimersByTimeAsync(REOPEN_MS);
    expect(channels).toHaveLength(2);
    channels[1]?.report('SUBSCRIBED');
    expect(onStatus).toHaveBeenLastCalledWith(true);
    stop();
  });

  it('tries again when there is no token right now', async () => {
    setAuth.mockRejectedValueOnce(new Error('offline'));
    const onStatus = vi.fn();
    const stop = createListener(client)({ topic: 'match:1', events: {}, onStatus });
    await settle();
    expect(onStatus).toHaveBeenCalledWith(false);
    await vi.advanceTimersByTimeAsync(REOPEN_MS);
    expect(channels).toHaveLength(1);
    stop();
  });
});
