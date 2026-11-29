import { describe, expect, it } from 'vitest';
import {
  PAIR_CALLS_PER_HOUR,
  PASTE_NAMES_PER_USER_PER_DAY,
  createCaps,
  memoryCounter,
  sqlCaps,
} from '../../src/ai/caps';
import { sqlCounter } from '../../src/store/sqlStore';
import { sqliteClient } from '../store/sqliteClient';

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

describe('sqlCaps', () => {
  it('counts in sc_counter, so racing pair calls never pass the hourly limit and no call is lost', async () => {
    const sql = sqliteClient();
    const caps = sqlCaps(sqlCounter({ sql }));
    const calls = PAIR_CALLS_PER_HOUR + 5;
    const allowed = await Promise.all(Array.from({ length: calls }, () => caps.allowPair('2026-12-08T09:00:00Z')));
    expect(allowed.filter(Boolean).length).toBeLessThanOrEqual(PAIR_CALLS_PER_HOUR);
    expect(await caps.allowPair('2026-12-08T09:59:00Z')).toBe(false);
    expect(await caps.allowPair('2026-12-08T10:00:00Z')).toBe(true);
    const rows = sql.db.prepare('SELECT k, n FROM sc_counter ORDER BY k').all();
    expect(rows).toEqual([{ k: 'sc:ai:pair:2026-12-08T09', n: calls + 1 }, { k: 'sc:ai:pair:2026-12-08T10', n: 1 }]);
  });

  it('does not load Forge until the first count', () => {
    expect(() => sqlCaps()).not.toThrow();
  });
});
