// Forge SQL is metered (100,000 requests a month on the free tier), so the app's own SQL per Load and per
// five-minute tick is pinned here. sqlStore runs over node:sqlite; every prepared statement is one request.
// The kit's own SQL (kit_job, kit_seed_object) is faked in this harness and is not counted.
import { describe, expect, it, vi } from 'vitest';
import { flushDueComments, makeFlushComments } from '../../src/jobs/flushComments';
import { sqlStore } from '../../src/store/sqlStore';
import { sqliteClient } from '../store/sqliteClient';
import { seedHarness } from './seedHarness';

describe('SQL cost', () => {
  it('keeps one Load and the five-minute flush within budget', async () => {
    const client = sqliteClient();
    const store = sqlStore({ sql: client });
    await seedHarness({ store }).seed('A');
    // 3,108 before the one-statement signature index (2026-12-04); 2,674 after.
    expect(client.log.length).toBeLessThanOrEqual(2_700);

    // A full pass costs about 6 statements per cause with an issue (29 for Week A), 8,000+ a day at one per tick.
    let before = client.log.length;
    await flushDueComments(store, '2030-01-01T00:00:00.000Z');
    expect(client.log.length - before).toBeLessThanOrEqual(30);

    // So the scheduled flush runs only while a job has marked comments due: an idle tick costs no SQL.
    before = client.log.length;
    const kv = { get: vi.fn(async () => undefined), set: vi.fn(), delete: vi.fn() };
    expect(await makeFlushComments(async () => store, { kv })()).toEqual({ posted: 0, skipped: 0 });
    expect(client.log.length - before).toBe(0);
  }, 120_000);
});
