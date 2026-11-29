import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../src/store/memoryStore';
import { contractCause, contractRun, storeContract } from './storeContract';

storeContract('memoryStore', () => Promise.resolve(memoryStore()));

// Behavior beyond the Store contract that the pipeline relies on (sqlStore should match it; see the WP-E5 notes).
describe('memoryStore extras', () => {
  it('keeps a stored Jira key and the later comment baseline when a cause is upserted without them', async () => {
    const s = memoryStore();
    await s.upsertCause(contractCause('c1'));
    await s.setJiraKey('c1', 'SHOP-7', 'created');
    await s.logComment('c1', '2026-11-20T12:00:00.000Z', 1);
    await s.upsertCause(contractCause('c1', { jiraKey: null, lastCommentEventAt: '2026-11-20T11:00:00.000Z' }));
    const [c] = await s.causes();
    expect(c.jiraKey).toBe('SHOP-7');
    expect(c.lastCommentEventAt).toBe('2026-11-20T12:00:00.000Z');
  });

  it('lists runs in event order and keeps a log of comments', async () => {
    const s = memoryStore();
    await s.insertRun(contractRun('late', { startedAt: '2026-11-20T12:00:00.000Z' }));
    await s.insertRun(contractRun('early', { startedAt: '2026-11-20T08:00:00.000Z' }));
    expect((await s.runs({})).map((r) => r.id)).toEqual(['early', 'late']);
    await s.upsertCause(contractCause('c1'));
    await s.logComment('c1', '2026-11-20T12:00:00.000Z', 2);
    expect(await s.commentLog()).toEqual([{ causeId: 'c1', throughEventAt: '2026-11-20T12:00:00.000Z', runCount: 2 }]);
  });
});
