import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PAIR_CALLS_PER_HOUR,
  PASTE_NAMES_PER_USER_PER_DAY,
  createCaps,
  kvsCounter,
  memoryCounter,
} from '../../src/ai/caps';

describe('memoryCounter', () => {
  it('counts per key and window, starting again at 1 in a new window', async () => {
    const c = memoryCounter();
    expect(await c.incr('k', 'w1')).toBe(1);
    expect(await c.incr('k', 'w1')).toBe(2);
    expect(await c.incr('other', 'w1')).toBe(1);
    expect(await c.incr('k', 'w2')).toBe(1);
  });
});

describe('allowPair', () => {
  it('allows 30 pairs in a UTC hour and refuses the 31st', async () => {
    const caps = createCaps(memoryCounter());
    for (let i = 0; i < PAIR_CALLS_PER_HOUR; i++) expect(await caps.allowPair('2026-12-08T09:00:00Z')).toBe(true);
    expect(await caps.allowPair('2026-12-08T09:59:59Z')).toBe(false);
  });

  it('starts a fresh allowance at the next UTC hour', async () => {
    const caps = createCaps(memoryCounter(), { pairsPerHour: 1 });
    expect(await caps.allowPair('2026-12-08T09:30:00Z')).toBe(true);
    expect(await caps.allowPair('2026-12-08T09:31:00Z')).toBe(false);
    expect(await caps.allowPair('2026-12-08T10:00:00Z')).toBe(true);
  });

  it('reads the hour in UTC whatever offset the timestamp carries', async () => {
    const caps = createCaps(memoryCounter(), { pairsPerHour: 1 });
    expect(await caps.allowPair('2026-12-08T09:30:00Z')).toBe(true);
    expect(await caps.allowPair('2026-12-08T11:45:00+02:00')).toBe(false); // 09:45 UTC, same hour
  });

  it('refuses when the time cannot be read, instead of spending blind', async () => {
    expect(await createCaps(memoryCounter()).allowPair('not a time')).toBe(false);
  });
});

describe('allowPaste', () => {
  it('allows 20 per user per UTC day and refuses the 21st', async () => {
    const caps = createCaps(memoryCounter());
    for (let i = 0; i < PASTE_NAMES_PER_USER_PER_DAY; i++) {
      expect(await caps.allowPaste('user-1', '2026-12-08T01:00:00Z')).toBe(true);
    }
    expect(await caps.allowPaste('user-1', '2026-12-08T23:59:00Z')).toBe(false);
  });

  it('counts each user separately and resets the next day', async () => {
    const caps = createCaps(memoryCounter(), { pastesPerDay: 1 });
    expect(await caps.allowPaste('user-1', '2026-12-08T10:00:00Z')).toBe(true);
    expect(await caps.allowPaste('user-1', '2026-12-08T11:00:00Z')).toBe(false);
    expect(await caps.allowPaste('user-2', '2026-12-08T11:00:00Z')).toBe(true);
    expect(await caps.allowPaste('user-1', '2026-12-09T00:00:00Z')).toBe(true);
  });

  it('keeps the pair counter and the paste counter apart', async () => {
    const caps = createCaps(memoryCounter(), { pairsPerHour: 1, pastesPerDay: 1 });
    expect(await caps.allowPair('2026-12-08T10:00:00Z')).toBe(true);
    expect(await caps.allowPaste('user-1', '2026-12-08T10:00:00Z')).toBe(true);
  });
});

describe('kvsCounter', () => {
  const store = new Map<string, number>();
  const set = vi.fn(async (k: string, v: number) => void store.set(k, v));

  beforeEach(() => {
    store.clear();
    set.mockClear();
    vi.resetModules();
    vi.doMock('@forge/kvs', () => ({ kvs: { get: async (k: string) => store.get(k), set } }));
  });

  it('stores one counter per key and window with a two-day expiry', async () => {
    const { kvsCounter: fresh } = await import('../../src/ai/caps');
    const c = fresh();
    expect(await c.incr('sc:ai:pair', '2026-12-08T09')).toBe(1);
    expect(await c.incr('sc:ai:pair', '2026-12-08T09')).toBe(2);
    expect(await c.incr('sc:ai:pair', '2026-12-08T10')).toBe(1);
    expect(store.get('sc:ai:pair:2026-12-08T09')).toBe(2);
    expect(set).toHaveBeenLastCalledWith('sc:ai:pair:2026-12-08T10', 1, { ttl: { value: 2, unit: 'DAYS' } });
  });

  it('does not load Forge until the first count', () => {
    expect(() => kvsCounter()).not.toThrow();
  });
});
