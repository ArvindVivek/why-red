import { timingSafeEqual } from 'node:crypto';
import type { WebTriggerRequest, WebTriggerResponse } from '@forge/api';
import { Queue, type AsyncEvent } from '@forge/events';
import { migrationRunner, sql } from '@forge/sql';

// Design 5.1: a body over 128 KB is refused before parsing; the 64 KB tail plus 64 KB JUnit fits under it.
const MAX_BODY_BYTES = 128 * 1024;
const SECRET_HEADER = 'x-sc3-secret';
// The results endpoint returns at most this many rows; 214 seed rows plus a 200 load batch fit.
const MAX_RESULT_ROWS = 2000;

const queue = new Queue({ key: 'sc3-runs' });

function json(statusCode: number, body: unknown): WebTriggerResponse {
  return { statusCode, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(body) };
}

function header(req: WebTriggerRequest, name: string): string | undefined {
  // VERIFY in SC3: header names arrive lower-cased; the loop covers any other casing.
  const direct = req.headers?.[name]?.[0];
  if (direct !== undefined) return direct;
  const found = Object.entries(req.headers ?? {}).find(([k]) => k.toLowerCase() === name);
  return found?.[1]?.[0];
}

// The spike reads the secret from a Forge variable so the load script can know it. The production app generates
// it per install and keeps it in kvs.setSecret (CLAUDE.md, Secrets); SC3 measures speed, not key handling.
function secretOk(req: WebTriggerRequest): boolean {
  const expected = process.env.SC3_INGEST_SECRET ?? '';
  const given = header(req, SECRET_HEADER) ?? '';
  if (!expected || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

let migrated = false;
async function migrate(): Promise<void> {
  if (migrated) return;
  // Times are epoch milliseconds so the load script can subtract them without parsing.
  await migrationRunner
    .enqueue(
      'v001_sc3_run',
      `CREATE TABLE IF NOT EXISTS sc3_run (
        run_id VARCHAR(128) PRIMARY KEY,
        batch VARCHAR(64) NOT NULL,
        posted_at BIGINT NOT NULL,
        received_at BIGINT NOT NULL,
        enqueued_at BIGINT NOT NULL,
        processed_at BIGINT NOT NULL,
        body_bytes INT NOT NULL,
        log_tail_bytes INT NOT NULL,
        dup_count INT NOT NULL DEFAULT 0,
        KEY sc3_run_batch (batch)
      )`,
    )
    .run();
  migrated = true;
}

interface RowRequest {
  runId: string;
  batch: string;
  postedAt: number;
  receivedAt: number;
  enqueuedAt: number;
  bodyBytes: number;
  logTailBytes: number;
}

interface ResultRow {
  run_id: string;
  posted_at: number;
  received_at: number;
  enqueued_at: number;
  processed_at: number;
  dup_count: number;
}

async function results(batch: string): Promise<WebTriggerResponse> {
  await migrate();
  const res = await sql
    .prepare<ResultRow>(
      `SELECT run_id, posted_at, received_at, enqueued_at, processed_at, dup_count
       FROM sc3_run WHERE batch = ? ORDER BY processed_at LIMIT ${MAX_RESULT_ROWS}`,
    )
    .bindParams(batch)
    .execute();
  // Compact rows: [runId, postedAt, receivedAt, enqueuedAt, processedAt, dupCount]. BIGINT may come back as text.
  const rows = res.rows.map((r) => [
    r.run_id,
    Number(r.posted_at),
    Number(r.received_at),
    Number(r.enqueued_at),
    Number(r.processed_at),
    Number(r.dup_count),
  ]);
  return json(200, { ok: true, batch, now: Date.now(), count: rows.length, rows });
}

// POST: one run payload. GET ?results=<batch>: the timings the load script reads back. Both need the secret.
export async function ingest(req: WebTriggerRequest): Promise<WebTriggerResponse> {
  const receivedAt = Date.now();
  if (!secretOk(req)) return json(401, { ok: false, reason: 'unauthorized' });
  try {
    const batchQuery = req.queryParameters?.results?.[0];
    if (req.method === 'GET' && batchQuery) return await results(batchQuery);
    if (req.method !== 'POST') return json(405, { ok: false, reason: 'POST a run, or GET ?results=<batch>' });

    const bodyBytes = Buffer.byteLength(req.body ?? '', 'utf8');
    if (bodyBytes > MAX_BODY_BYTES) return json(413, { ok: false, reason: 'body over 128 KB', bodyBytes });

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return json(400, { ok: false, reason: 'body is not JSON' });
    }
    if (typeof payload.runId !== 'string' || !payload.runId) return json(400, { ok: false, reason: 'runId missing' });

    // The load script sends these two outside the IngestPayload contract, at the top level, for timing only.
    const batch = typeof payload.sc3Batch === 'string' ? payload.sc3Batch : 'none';
    const postedAt = typeof payload.sc3PostedAt === 'number' ? payload.sc3PostedAt : receivedAt;
    const logTailBytes = typeof payload.logTail === 'string' ? Buffer.byteLength(payload.logTail, 'utf8') : 0;

    // The production event carries the payload (with its 64 KB tail) to the consumer. The spike sends the tail too,
    // so the queue sees real event sizes, and drops it in the consumer. The events limit is 200 KB per push.
    const row: RowRequest = {
      runId: payload.runId,
      batch,
      postedAt,
      receivedAt,
      enqueuedAt: Date.now(),
      bodyBytes,
      logTailBytes,
    };
    const { jobId } = await queue.push({ body: { ...row, logTail: payload.logTail ?? null } });
    return json(202, { ok: true, runId: row.runId, jobId, ms: Date.now() - receivedAt });
  } catch (e) {
    // Never echo the request; the error name and message are enough to debug a spike.
    // code and details are set on @forge/events InternalServerError (the push API's own reason).
    const extra = e as { code?: unknown; details?: unknown };
    console.error(
      '[sc3] ingest failed',
      e instanceof Error ? `${e.name}: ${e.message}` : String(e),
      JSON.stringify({ code: extra?.code, details: extra?.details }),
    );
    return json(500, { ok: false, reason: 'internal error' });
  }
}

// VERIFY in SC3: with the function-form consumer the handler gets (event, context) and the pushed body is
// event.body. If the manifest uses the resolver form instead, the body arrives as `payload` in a Resolver.
export async function consume(event: AsyncEvent): Promise<void> {
  const b = (event.body ?? {}) as unknown as RowRequest;
  if (typeof b.runId !== 'string') {
    console.error('[sc3] consumer got an event without runId', JSON.stringify(Object.keys(event.body ?? {})));
    return;
  }
  await migrate();
  // A retried event (or a duplicate post) bumps dup_count instead of failing on the primary key.
  await sql
    .prepare(
      `INSERT INTO sc3_run
        (run_id, batch, posted_at, received_at, enqueued_at, processed_at, body_bytes, log_tail_bytes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE dup_count = dup_count + 1`,
    )
    .bindParams(b.runId, b.batch, b.postedAt, b.receivedAt, b.enqueuedAt, Date.now(), b.bodyBytes, b.logTailBytes)
    .execute();
  console.log('[sc3] row', JSON.stringify({ runId: b.runId, batch: b.batch, retry: event.retryContext ?? null }));
}
