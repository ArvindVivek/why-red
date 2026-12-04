import { describe, expect, it, vi } from 'vitest';
import { makeFiveMinute } from '../../src/jobs/fiveMinute';

describe('five-minute trigger', () => {
  it('runs the reaper, then the flush', async () => {
    const order: string[] = [];
    const run = makeFiveMinute(
      async () => { order.push('reap'); return { requeued: 1 }; },
      async () => { order.push('flush'); return { posted: 2, skipped: 0 }; },
    );
    expect(await run({}, {})).toEqual({ reaper: { requeued: 1 }, flush: { posted: 2, skipped: 0 } });
    expect(order).toEqual(['reap', 'flush']);
  });

  it('still flushes when the reaper throws, and still returns when the flush throws', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const flush = vi.fn(async () => { throw new Error('boom'); });
    const run = makeFiveMinute(async () => { throw new Error('reap down'); }, flush);
    expect(await run({}, {})).toEqual({ reaper: null, flush: null });
    expect(flush).toHaveBeenCalledTimes(1);
    expect(err).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });

  it('runs the graph sweep last, and a sweep failure never fails the trigger', async () => {
    const order: string[] = [];
    const run = makeFiveMinute(
      async () => { order.push('reap'); return 1; },
      async () => { order.push('flush'); return 2; },
      async () => { order.push('graph'); return true; },
    );
    expect(await run({}, {})).toEqual({ reaper: 1, flush: 2, graph: true });
    expect(order).toEqual(['reap', 'flush', 'graph']);
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = makeFiveMinute(async () => 1, async () => 2, async () => { throw new Error('kvs down'); });
    expect(await broken({}, {})).toEqual({ reaper: 1, flush: 2, graph: null });
    err.mockRestore();
  });
});
