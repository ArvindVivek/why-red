import { describe, expect, it } from 'vitest';
import { privacyAdapter } from '../../src/privacy/adapter';
import { SEED_JOB } from '../../src/seed/seedJob';
import { UNSEED_JOB } from '../../src/seed/unseed';
import { sqliteClient, type SqliteClient } from '../store/sqliteClient';

// kit_job as the kit creates it (the columns the adapter reads), so the adapter's exact SQL runs.
function withKitJob(): SqliteClient {
  const c = sqliteClient();
  c.db.exec(`CREATE TABLE kit_job (id TEXT PRIMARY KEY, type TEXT NOT NULL, payload_json TEXT NOT NULL,
    updated_at TEXT NOT NULL, owner_account_id TEXT NULL)`);
  return c;
}

function addJob(c: SqliteClient, id: string, type: string, payload: unknown, updatedAt: string): void {
  c.db.prepare('INSERT INTO kit_job (id, type, payload_json, updated_at, owner_account_id) VALUES (?, ?, ?, ?, ?)')
    .run(id, type, JSON.stringify(payload), updatedAt, 'acct-owner');
}

function payloadOf(c: SqliteClient, id: string): unknown {
  const row = c.db.prepare('SELECT payload_json FROM kit_job WHERE id = ?').get(id) as { payload_json: string };
  return JSON.parse(row.payload_json);
}

describe('privacy adapter', () => {
  it('reports nothing when no sample week was ever loaded', async () => {
    const c = withKitJob();
    await expect(privacyAdapter({ sql: c }).collect()).resolves.toEqual([]);
  });

  it('reports the lead of each Load sample week job with its last write, and nothing from other jobs', async () => {
    const c = withKitJob();
    addJob(c, 'j1', SEED_JOB, { week: 'A', lead: 'acct-lead-1' }, '2026-12-04 10:00:00.123');
    addJob(c, 'j2', UNSEED_JOB, { lead: 'acct-not-a-lead' }, '2026-12-04 11:00:00.000');
    addJob(c, 'j3', SEED_JOB, { week: 'A', lead: '' }, '2026-12-04 12:00:00.000');
    addJob(c, 'j4', SEED_JOB, 'not an object', '2026-12-04 12:00:00.000');
    await expect(privacyAdapter({ sql: c }).collect()).resolves.toEqual([
      { accountId: 'acct-lead-1', updatedAt: '2026-12-04T10:00:00.123Z' },
    ]);
  });

  it('reports paste-cap counters by account, if that cap is ever used', async () => {
    const c = withKitJob();
    c.db.prepare('INSERT INTO sc_counter (k, n, expires_at) VALUES (?, 1, ?)').run('sc:ai:paste:acct-p:2026-12-04', '2026-12-06T00:00:00.000Z');
    c.db.prepare('INSERT INTO sc_counter (k, n, expires_at) VALUES (?, 1, ?)').run('sc:ai:site:2026-12-04', '2026-12-06T00:00:00.000Z');
    await expect(privacyAdapter({ sql: c }).collect()).resolves.toEqual([
      { accountId: 'acct-p', updatedAt: '2026-12-06T00:00:00.000Z' },
    ]);
  });

  it('erase blanks only the closed accounts, keeps the rest of the payload, and is idempotent', async () => {
    const c = withKitJob();
    addJob(c, 'j1', SEED_JOB, { week: 'A', lead: 'acct-closed' }, '2026-12-04 10:00:00.000');
    addJob(c, 'j2', SEED_JOB, { week: 'A', lead: 'acct-open' }, '2026-12-04 10:00:00.000');
    c.db.prepare('INSERT INTO sc_counter (k, n, expires_at) VALUES (?, 1, ?)').run('sc:ai:paste:acct-closed:2026-12-04', '2026-12-06T00:00:00.000Z');
    const adapter = privacyAdapter({ sql: c });
    await adapter.erase(['acct-closed']);
    await adapter.erase(['acct-closed']);
    expect(payloadOf(c, 'j1')).toEqual({ week: 'A', lead: '' });
    expect(payloadOf(c, 'j2')).toEqual({ week: 'A', lead: 'acct-open' });
    expect(c.db.prepare('SELECT COUNT(*) AS n FROM sc_counter').get()).toEqual({ n: 0 });
    await expect(adapter.collect()).resolves.toEqual([{ accountId: 'acct-open', updatedAt: '2026-12-04T10:00:00.000Z' }]);
  });

  it('erase with no ids touches nothing', async () => {
    const c = withKitJob();
    const before = c.log.length;
    await privacyAdapter({ sql: c }).erase([]);
    expect(c.log.length).toBe(before);
  });
});
