import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setKitRuntime } from '../../src/kitAdapter';
import { BRAND } from '../../src/brand';
import { memoryCounter } from '../../src/ai/caps';
import {
  BODY_MAX_BYTES, INGEST_MESSAGES, POSTS_PER_HOUR, makeIngestHandler, rateWindow, type WebTriggerRequest,
} from '../../src/ingest/webtrigger';
import { PROCESS_RUN_JOB } from '../../src/ingest/ingestPayload';
import { sqlCounter, sqlStore } from '../../src/store/sqlStore';
import { sqliteClient } from '../store/sqliteClient';
import { makeFakeJobs } from '../jobs/fakeJobs';
import { livePayload } from './payloads';

const SECRET = 'k9Vq3xY0bE2mTfL8wR1sZ7nA4cH6dJ5gP0uK2iO9yQe';
const NOW = Date.parse('2026-12-08T09:45:00.000Z');

function setup(opts: { secret?: string | null } = {}) {
  const client = sqliteClient();
  const store = sqlStore({ sql: client, now: () => NOW });
  const jobs = makeFakeJobs();
  jobs.runtime.defineJob?.(PROCESS_RUN_JOB, []);
  setKitRuntime(jobs.runtime);
  const handler = makeIngestHandler({
    getStore: async () => store,
    getSecret: async () => (opts.secret === undefined ? SECRET : opts.secret),
    counter: sqlCounter({ sql: client, now: () => NOW }),
    now: () => NOW,
  });
  const rowCount = (table: string): number =>
    (client.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return { client, store, jobs, handler, rowCount };
}

const post = (body: unknown, headers: WebTriggerRequest['headers'] = { [BRAND.ingestSecretHeader.toLowerCase()]: [SECRET] }): WebTriggerRequest => ({
  method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body),
});

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setKitRuntime(null);
  vi.restoreAllMocks();
});

describe('ingest web trigger', () => {
  it('stores a good build, queues sc.processRun once, and answers 202 in JSON', async () => {
    const { handler, jobs, rowCount } = setup();
    const res = await handler(post(livePayload()));
    expect(res.statusCode).toBe(202);
    expect(res.headers['Content-Type']).toEqual(['application/json']);
    expect(JSON.parse(res.body)).toEqual({ message: INGEST_MESSAGES.accepted, runId: 'live:github:shop-web:1001:build:1' });
    expect(rowCount('sc_run')).toBe(1);
    expect(jobs.jobs.map((j) => [j.type, j.idemKey])).toEqual([[PROCESS_RUN_JOB, 'run:live:github:shop-web:1001:build:1']]);
  });

  it('answers 401 for a wrong, missing or empty secret and stores nothing', async () => {
    const { handler, rowCount } = setup();
    const header = BRAND.ingestSecretHeader.toLowerCase();
    for (const headers of [{ [header]: ['wrong'] }, {}, { [header]: [''] }, { [header]: [`${SECRET} `] }]) {
      const res = await handler(post(livePayload(), headers));
      expect(res.statusCode).toBe(401);
      expect(JSON.parse(res.body).message).toBe(INGEST_MESSAGES.secret);
    }
    expect(rowCount('sc_run')).toBe(0);
  });

  it('answers 401 before any secret exists', async () => {
    const { handler } = setup({ secret: null });
    expect((await handler(post(livePayload()))).statusCode).toBe(401);
  });

  it('reads the secret header in any case, as a list or a plain string', async () => {
    const { handler } = setup();
    expect((await handler(post(livePayload(), { 'X-Same-Cause-Secret': SECRET }))).statusCode).toBe(202);
    expect((await handler(post(livePayload({ runId: '1002' }), { 'x-same-cause-secret': [SECRET] }))).statusCode).toBe(202);
  });

  it('answers 413 for a body over 128 KB, before checking the secret', async () => {
    const { handler, rowCount } = setup();
    const big = JSON.stringify({ ...livePayload(), pad: 'x'.repeat(BODY_MAX_BYTES) });
    const res = await handler(post(big, {}));
    expect(res.statusCode).toBe(413);
    expect(JSON.parse(res.body).message).toBe(INGEST_MESSAGES.tooBig);
    expect(rowCount('sc_run')).toBe(0);
  });

  it('answers 429 after 600 posts in one hour, and lets posts in again the next hour', async () => {
    let now = NOW;
    const counter = memoryCounter();
    const { store, jobs } = setup();
    setKitRuntime(jobs.runtime);
    const handler = makeIngestHandler({ getStore: async () => store, getSecret: async () => SECRET, counter, now: () => now });
    for (let i = 0; i < POSTS_PER_HOUR; i++) await counter.incr('sc:rate', rateWindow(now));
    const res = await handler(post(livePayload()));
    expect(res.statusCode).toBe(429);
    expect(JSON.parse(res.body).message).toBe(INGEST_MESSAGES.rate);
    now += 3_600_000;
    expect((await handler(post(livePayload()))).statusCode).toBe(202);
  });

  it('counts the hourly rate in sc_counter under sc:rate:{yyyy-mm-dd-hh}', async () => {
    const { handler, client } = setup();
    await handler(post(livePayload()));
    await handler(post(livePayload({ runId: '1002' })));
    expect(rateWindow(NOW)).toBe('2026-12-08-09');
    expect(client.db.prepare('SELECT k, n FROM sc_counter').all()).toEqual([{ k: 'sc:rate:2026-12-08-09', n: 2 }]);
  });

  it('answers 409 for the same idempotency key and never stores a second row', async () => {
    const { handler, jobs, rowCount } = setup();
    expect((await handler(post(livePayload()))).statusCode).toBe(202);
    const again = await handler(post(livePayload({ logTail: 'a different log' })));
    expect(again.statusCode).toBe(409);
    expect(JSON.parse(again.body).message).toBe(INGEST_MESSAGES.duplicate);
    expect(rowCount('sc_run')).toBe(1);
    expect(jobs.jobs).toHaveLength(1);
    // A new attempt is a new build.
    expect((await handler(post(livePayload({ attempt: 2 })))).statusCode).toBe(202);
    expect(rowCount('sc_run')).toBe(2);
  });

  it('answers 400 with one plain sentence for bad JSON or a bad field', async () => {
    const { handler, rowCount } = setup();
    const notJson = await handler(post('{"ci":'));
    expect(notJson.statusCode).toBe(400);
    expect(JSON.parse(notJson.body).message).toBe(INGEST_MESSAGES.json);
    const badSha = await handler(post({ ...livePayload(), sha: 'XYZ' }));
    expect(badSha.statusCode).toBe(400);
    expect(JSON.parse(badSha.body).message).toBe('Field sha must be a commit id: 7 to 40 lowercase hex characters.');
    expect(rowCount('sc_run')).toBe(0);
  });

  it('drops unknown fields and a live simulated flag before storing', async () => {
    const { handler, jobs } = setup();
    await handler(post({ ...livePayload(), author: 'Dana', simulated: true }));
    const body = jobs.jobs[0].payload as { payload: Record<string, unknown>; run: Record<string, unknown> };
    expect(body.payload).not.toHaveProperty('author');
    expect(body.payload).not.toHaveProperty('simulated');
    expect(body.run).not.toHaveProperty('author');
    expect(body.run.source).toBe('live');
  });

  it('answers 405 for anything but POST', async () => {
    const { handler } = setup();
    expect((await handler({ ...post(livePayload()), method: 'GET' })).statusCode).toBe(405);
  });

  it('answers 503 with a plain message when storage fails, and logs the details to the console only', async () => {
    const handler = makeIngestHandler({
      getStore: async () => { throw new Error('ER_CONN: tidb unreachable at 10.0.0.1'); },
      getSecret: async () => SECRET,
      counter: memoryCounter(),
    });
    const res = await handler(post(livePayload()));
    expect(res.statusCode).toBe(503);
    expect(res.body).not.toContain('tidb');
    expect(JSON.parse(res.body).message).toBe(INGEST_MESSAGES.failed);
    expect(console.error).toHaveBeenCalled();
  });
});
