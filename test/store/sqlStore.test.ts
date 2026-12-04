import { describe, expect, it } from 'vitest';
import { APP_MIGRATIONS } from '../../src/store/migrations';
import { JIRA_CLAIM_STALE_MS, isDuplicateKey, sqlCounter, sqlStore } from '../../src/store/sqlStore';
import { contractCause, contractFailure, contractRun, storeContract } from './storeContract';
import { forgeDuplicateError, sqliteClient } from './sqliteClient';

storeContract('sqlStore', () => Promise.resolve(sqlStore({ sql: sqliteClient() })));

describe('sqlStore extras', () => {
  it('keeps a stored Jira key and the later comment baseline when a cause is upserted without them', async () => {
    const s = sqlStore({ sql: sqliteClient() });
    await s.upsertCause(contractCause('c1'));
    await s.setJiraKey('c1', 'SHOP-7', 'created');
    await s.logComment('c1', '2026-11-20T12:00:00.000Z', 1);
    await s.upsertCause(contractCause('c1', { jiraKey: null, lastCommentEventAt: '2026-11-20T11:00:00.000Z' }));
    const [c] = await s.causes();
    expect(c.jiraKey).toBe('SHOP-7');
    expect(c.lastCommentEventAt).toBe('2026-11-20T12:00:00.000Z');
  });

  it('lets another run reclaim a create that has been stuck in creating past the stale cutoff', async () => {
    let t = Date.parse('2026-11-20T10:00:00.000Z');
    const s = sqlStore({ sql: sqliteClient(), now: () => t });
    await s.upsertCause(contractCause('c1'));
    expect(await s.claimJiraCreate('c1')).toBe(true);
    t += JIRA_CLAIM_STALE_MS - 1000;
    expect(await s.claimJiraCreate('c1')).toBe(false);
    t += 2000;
    expect(await s.claimJiraCreate('c1')).toBe(true);
    await s.setJiraKey('c1', 'SHOP-1', 'created');
    t += JIRA_CLAIM_STALE_MS * 2;
    expect(await s.claimJiraCreate('c1')).toBe(false);
  });

  it('writes a failure id once when a job step is retried', async () => {
    const s = sqlStore({ sql: sqliteClient() });
    await s.insertRun(contractRun('r1'));
    await s.insertFailures([contractFailure('f1', 'r1', 'h1')]);
    await s.insertFailures([contractFailure('f1', 'r1', 'h1'), contractFailure('f2', 'r1', 'h2')]);
    expect((await s.failures({ runId: 'r1' })).map((f) => f.id)).toEqual(['f1', 'f2']);
  });

  it('removes only live runs older than the cutoff, with their failures and verdicts, and keeps causes', async () => {
    const s = sqlStore({ sql: sqliteClient() });
    await s.insertRun(contractRun('old', { source: 'live', startedAt: '2026-10-01T00:00:00.000Z', workItemKey: 'SHOP-1' }));
    await s.insertRun(contractRun('new', { source: 'live', startedAt: '2026-11-20T00:00:00.000Z' }));
    await s.insertRun(contractRun('seed', { source: 'weekA', startedAt: '2026-10-01T00:00:00.000Z' }));
    await s.insertFailures([contractFailure('f-old', 'old', 'h1')]);
    await s.upsertCause(contractCause('c1', { signatureHashes: ['h1'] }));
    await s.putVerdict({ runId: 'old', workItemKey: 'SHOP-1', verdict: 'possibly_yours', evidenceType: null, evidenceRunId: null, evidenceText: 'x', nextStep: 'y', causeIds: [], computedAt: '2026-10-01T00:00:00.000Z' });
    expect(await s.removeLiveBefore('2026-10-29T00:00:00.000Z')).toBe(1);
    expect((await s.runs({})).map((r) => r.id).sort()).toEqual(['new', 'seed']);
    expect(await s.failures({ runId: 'old' })).toEqual([]);
    expect(await s.latestVerdict('SHOP-1')).toBeNull();
    expect((await s.causes()).map((c) => c.id)).toEqual(['c1']);
  });

  it('knows whether a run is stored', async () => {
    const s = sqlStore({ sql: sqliteClient() });
    await s.insertRun(contractRun('r1'));
    expect(await s.hasRun('r1')).toBe(true);
    expect(await s.hasRun('r2')).toBe(false);
  });

  it('stores times as UTC ISO strings so string order is time order', async () => {
    const s = sqlStore({ sql: sqliteClient() });
    await s.insertRun(contractRun('r1', { startedAt: '2026-11-20T10:00:00+02:00' }));
    const [r] = await s.runs({ since: '2026-11-20T07:59:00Z' });
    expect(r.startedAt).toBe('2026-11-20T08:00:00.000Z');
  });

  it('applies every migration, each as one statement with a unique name', () => {
    const names = APP_MIGRATIONS.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
    for (const m of APP_MIGRATIONS) expect(m.ddl.trim().includes(';')).toBe(false);
    expect(() => sqliteClient()).not.toThrow();
  });

  it('recognizes the Forge SQL duplicate key error shapes', () => {
    expect(isDuplicateKey({ code: 'ER_DUP_ENTRY' })).toBe(true);
    expect(isDuplicateKey({ errno: 1062 })).toBe(true);
    expect(isDuplicateKey(new Error("Duplicate entry 'x' for key 'PRIMARY'"))).toBe(true);
    expect(isDuplicateKey(forgeDuplicateError('INSERT INTO sc_run'))).toBe(true);
    expect(isDuplicateKey(Object.assign(new Error('Unknown SQL execution error'), {
      code: 'SQL_EXECUTION_ERROR', context: { debug: { code: 'ER_PARSE_ERROR', errno: 1064 } },
    }))).toBe(false);
    expect(isDuplicateKey(new Error('syntax error'))).toBe(false);
    expect(isDuplicateKey(null)).toBe(false);
  });
});

describe('sqlCounter', () => {
  it('counts each call once, per key and window', async () => {
    const sql = sqliteClient();
    const c = sqlCounter({ sql });
    expect(await c.incr('ai', '2026-11-20')).toBe(1);
    expect(await c.incr('ai', '2026-11-20')).toBe(2);
    expect(await c.incr('ai', '2026-11-21')).toBe(1);
    expect(await c.incr('rate', '2026-11-20')).toBe(1);
  });

  it('never loses an increment when callers race', async () => {
    const sql = sqliteClient();
    const c = sqlCounter({ sql });
    const seen = await Promise.all(Array.from({ length: 20 }, () => c.incr('ai', 'w')));
    expect(Math.max(...seen)).toBe(20);
    const [row] = sql.db.prepare('SELECT n FROM sc_counter').all() as { n: number }[];
    expect(row.n).toBe(20);
  });

  it('lets retention sweep windows that are over', async () => {
    const sql = sqliteClient();
    let t = Date.parse('2026-11-20T00:00:00.000Z');
    await sqlCounter({ sql, now: () => t }).incr('ai', '2026-11-20');
    const s = sqlStore({ sql, now: () => t });
    expect(await s.removeExpiredCounters()).toBe(0);
    t += 3 * 86_400_000;
    expect(await s.removeExpiredCounters()).toBe(1);
  });
});
