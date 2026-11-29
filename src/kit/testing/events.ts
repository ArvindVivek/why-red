// Fake @forge/events Queue. InvocationError and InvocationErrorCode stay real.
// Note: the real `new InvocationError(opts)` returns plain JSON, { _retry: true, retryOptions },
// not an instance, so tests assert on that shape and never use instanceof.
//
//   vi.mock('@forge/events', async () => (await import('../testing/events')).eventsModule());
//   import { queueHub } from '../testing/events';
//   beforeEach(() => queueHub.reset());
//
//   queueHub.pushes            // every pushed event in order: { queue, body, delayInSeconds }
//   queueHub.failNextPush()    // the next push() rejects once
//   queueHub.take()            // remove and return the pushed events (to deliver them yourself)
//   queueHub.asAsyncEvent(p)   // wrap a push as the event a consumer receives; deliver it twice
//                              // to model at-least-once redelivery
import { vi } from 'vitest';
import type * as ForgeEvents from '@forge/events';

export interface PushRecord {
  queue: string;
  body: Record<string, unknown>;
  delayInSeconds?: number;
}

type PushEvent = { body: Record<string, unknown>; delayInSeconds?: number };

export class FakeQueueHub {
  pushes: PushRecord[] = [];
  private failures: Error[] = [];
  private seq = 0;

  reset(): void {
    this.pushes = [];
    this.failures = [];
    this.seq = 0;
  }

  failNextPush(error: Error = new Error('queue push failed')): void {
    this.failures.push(error);
  }

  take(): PushRecord[] {
    const out = this.pushes;
    this.pushes = [];
    return out;
  }

  asAsyncEvent(p: PushRecord, retryCount = 0) {
    this.seq += 1;
    return {
      body: structuredClone(p.body),
      queueName: p.queue,
      jobId: `forge-job-${this.seq}`,
      eventId: `event-${this.seq}`,
      ...(retryCount > 0 ? { retryContext: { retryCount, retryReason: 'FUNCTION_RETRY_REQUEST', retryData: undefined } } : {}),
    };
  }

  async push(queue: string, events: PushEvent | PushEvent[]): Promise<{ jobId: string }> {
    const failure = this.failures.shift();
    if (failure) throw failure;
    const list = Array.isArray(events) ? events : [events];
    for (const e of list) this.pushes.push({ queue, body: structuredClone(e.body), delayInSeconds: e.delayInSeconds });
    this.seq += 1;
    return { jobId: `forge-job-${this.seq}` };
  }
}

export const queueHub = new FakeQueueHub();

export class FakeQueue {
  readonly key: string;
  constructor(params: { key: string }) {
    this.key = params.key;
  }
  push(events: PushEvent | PushEvent[]): Promise<{ jobId: string }> {
    return queueHub.push(this.key, events);
  }
}

/** The object to return from a vi.mock('@forge/events') factory. */
export async function eventsModule() {
  const actual = await vi.importActual<typeof ForgeEvents>('@forge/events');
  return { ...actual, Queue: FakeQueue };
}
