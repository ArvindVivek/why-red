// Durable jobs on one queue (design section 4, contract C10). The queue event carries only
// { jobId, step }; the payload, state and progress live in kit_job, written through ./store.
// The step registry is filled by defineJob at module load and holds code only, never tenant data.
import { InvocationError, InvocationErrorCode, Queue } from '@forge/events';
import {
  HEARTBEAT_STALE_S,
  JOB_FAILED_MESSAGE,
  JOB_MAX_ATTEMPTS,
  JOB_NOT_FOUND_MESSAGE,
  JOB_PAYLOAD_MAX_BYTES,
  JOB_QUEUE,
  JOB_RETRY_DELAYS_S,
  JOB_UNKNOWN_TYPE_MESSAGE,
  MIGRATE_JOB_TYPE,
  PUSH_BACKOFF_MS,
  PUSH_TRIES,
  QUEUED_STALE_S,
  REAP_BATCH,
  REAP_MAX_TIMES,
  UNSTARTED_RESEND_S,
  UNSTARTED_STALE_S,
} from '../config';
import { now, sleep } from '../internal/clock';
import { runInJob } from '../internal/context';
import { isKitUserError } from '../internal/errors';
import { newId, sha256Hex } from '../internal/hash';
import { errorFields, logSafe, logWarn } from '../internal/log';
import { currentAccountId } from '../internal/runtime';
import { isDuplicateKeyError } from '../internal/sql';
import type { JobProgressCounts, JobStatus, JobStep, JobStepContext } from '../types';
import { runPendingMigrations } from '../sql/migrations';
import { jobStore, type JobRow } from './store';

// kit_job.message is VARCHAR(500).
const MESSAGE_MAX_CHARS = 500;
// kit_job.progress_done and progress_total are signed INT columns.
const PROGRESS_MAX = 2_147_483_647;

/**
 * ctx.progress counts as whole numbers with 1 <= total and 0 <= done <= total, or undefined when
 * they are missing or not numbers (the step's message still updates; the bar keeps step/total).
 */
export function cleanCounts(counts: { done?: unknown; total?: unknown } | undefined | null): JobProgressCounts | undefined {
  if (!counts || typeof counts.done !== 'number' || typeof counts.total !== 'number') return undefined;
  if (!Number.isFinite(counts.done) || !Number.isFinite(counts.total)) return undefined;
  const total = Math.min(PROGRESS_MAX, Math.floor(counts.total));
  if (total < 1) return undefined;
  return { done: Math.min(total, Math.max(0, Math.floor(counts.done))), total };
}
// kit_job.idem_key is VARCHAR(191), the longest key a utf8mb4 unique index allows; longer keys are hashed.
const IDEM_KEY_MAX_CHARS = 191;
// What getJob shows while kit_job cannot be read yet, for example before the first migration ran
// (design section 5). Queued, so JobProgress keeps polling instead of showing a failure.
export const JOB_SETTING_UP_MESSAGE = 'Setting up, one moment.';

type AnyStep = JobStep<unknown, unknown>;
const registry = new Map<string, AnyStep[]>();

let queue: Queue | null = null;
function jobQueue(): Queue {
  queue ??= new Queue({ key: JOB_QUEUE });
  return queue;
}

/** Push one event, trying PUSH_TRIES times. False when every try failed. */
async function push(jobId: string, step: number): Promise<boolean> {
  for (let tryNo = 1; ; tryNo++) {
    try {
      await jobQueue().push({ body: { jobId, step } });
      if (tryNo > 1) logSafe('jobs', 'queue push worked on a later try', { jobId, step, try: tryNo });
      return true;
    } catch (e) {
      if (tryNo >= PUSH_TRIES) {
        // The row stays queued; kit.getJob or the reaper sends it again (design section 4).
        logWarn('jobs', 'queue push failed; it will be resent', { jobId, step, tries: tryNo, ...errorFields(e, { trusted: true }) });
        return false;
      }
      logWarn('jobs', 'queue push failed; trying again', { jobId, step, try: tryNo, ...errorFields(e, { trusted: true }) });
      const waits: readonly number[] = PUSH_BACKOFF_MS;
      await sleep(waits[tryNo - 1] ?? PUSH_BACKOFF_MS[1]);
    }
  }
}

export function defineJob<P, S>(type: string, steps: JobStep<P, S>[]): void {
  if (steps.length === 0) throw new Error(`forge-agent-kit: job type "${type}" needs at least one step`);
  registry.set(type, steps as unknown as AnyStep[]);
}

export interface EnqueueOptions {
  /**
   * The account id of the person starting the job, normally `req.context.accountId` in a
   * resolver. kit.getJob shows the job's saved state and messages only to this person (or to
   * whoever the app's canViewJob allows). Left out, the kit reads the invoking user from the Forge
   * runtime; null records no owner, as for a job a trigger starts.
   */
  owner?: string | null;
}

function ownerFor(options: EnqueueOptions | undefined): string | null {
  if (options && options.owner !== undefined) return typeof options.owner === 'string' && options.owner !== '' ? options.owner : null;
  return currentAccountId() ?? null;
}

export async function enqueue<P>(type: string, payload: P, idemKey: string, options?: EnqueueOptions): Promise<{ jobId: string }> {
  const steps = registry.get(type);
  if (!steps) throw new Error(`forge-agent-kit: job type "${type}" is not defined; call defineJob at module load`);
  // v0.2.7: a deploy's new migrations run on the first job call (the install trigger's own
  // kit.migrate job runs them itself).
  if (type !== MIGRATE_JOB_TYPE) await runPendingMigrations();
  const payloadJson = JSON.stringify(payload ?? null);
  if (Buffer.byteLength(payloadJson, 'utf8') > JOB_PAYLOAD_MAX_BYTES) {
    throw new Error(`forge-agent-kit: the payload for job type "${type}" is over ${JOB_PAYLOAD_MAX_BYTES} bytes`);
  }
  const key = idemKey.length > IDEM_KEY_MAX_CHARS ? sha256Hex(idemKey) : idemKey;
  const at = now();
  const row: JobRow = {
    id: newId(),
    type,
    idemKey: key,
    status: 'queued',
    step: 0,
    total: steps.length,
    attempt: 0,
    reaped: 0,
    message: '',
    payloadJson,
    stateJson: null,
    heartbeatAt: null,
    createdAt: at,
    updatedAt: at,
    owner: ownerFor(options),
  };
  // A repeated key returns the job while it is queued or running. A done or failed job gives up
  // its key (retireIdemKey), so a later click starts afresh instead of being stuck on an old
  // result. Two tries cover a racing click that takes the freed key first.
  for (let tryNo = 1; ; tryNo++) {
    try {
      await jobStore.insert(row);
      break;
    } catch (e) {
      if (!isDuplicateKeyError(e)) throw e;
      const existing = await jobStore.findByIdemKey(key);
      if (existing && (existing.status === 'queued' || existing.status === 'running')) return { jobId: existing.id };
      if (tryNo >= 2) throw e;
      if (existing) await jobStore.retireIdemKey(existing.id, key);
    }
  }
  await push(row.id, 0);
  return { jobId: row.id };
}

export async function getJob(jobId: string): Promise<JobStatus> {
  return (await readJob(jobId)).status;
}

/** Who a job belongs to, for the kit.getJob access check. Null when the job was not found. */
export interface JobInfo {
  jobId: string;
  type: string;
  /** The account id recorded by enqueue, or null (a trigger's job, or an rc1 row). */
  owner: string | null;
}

/** getJob plus the job's type and owner (internal: the kit.getJob resolver uses it). */
export async function readJob(jobId: string): Promise<{ status: JobStatus; info: JobInfo | null }> {
  await runPendingMigrations(); // v0.2.7, see enqueue; never throws
  try {
    const row = jobId ? await jobStore.get(jobId) : null;
    if (!row) return { status: { status: 'failed', step: 0, total: 0, message: JOB_NOT_FOUND_MESSAGE }, info: null };
    const status: JobStatus = { status: row.status, step: row.step, total: row.total, message: row.message };
    // The job's own count (v0.2.5); absent until a step passes counts to ctx.progress.
    const counts = cleanCounts({ done: row.progressDone, total: row.progressTotal });
    if (counts) status.progress = counts;
    // The state the last finished step returned; absent until a step has saved one.
    if (row.stateJson !== null) status.state = JSON.parse(row.stateJson) as unknown;
    await resendIfUnstarted(row);
    return { status, info: { jobId: row.id, type: row.type, owner: row.owner } };
  } catch (e) {
    logWarn('jobs', 'getJob could not read kit_job', errorFields(e, { trusted: true }));
    return { status: { status: 'queued', step: 0, total: 0, message: JOB_SETTING_UP_MESSAGE }, info: null };
  }
}

/**
 * The poll-driven resend (UNSTARTED_RESEND_S): a job never claimed after that long lost its first
 * event, usually to a push that failed right after a deploy. Only never-claimed jobs qualify, so
 * a retry waiting out its retryAfter is never sped up. touchUnstarted lets one poller win.
 */
async function resendIfUnstarted(row: JobRow): Promise<void> {
  if (row.status !== 'queued' || row.step !== 0 || row.attempt !== 0) return;
  const at = now();
  const before = at - UNSTARTED_RESEND_S * 1000;
  if (row.updatedAt >= before) return;
  try {
    if ((await jobStore.touchUnstarted(row.id, at, before)) !== 1) return;
    logSafe('jobs', 'job not started yet; resending its first event', { jobId: row.id });
    await push(row.id, 0);
  } catch (e) {
    logWarn('jobs', 'resend failed', { jobId: row.id, ...errorFields(e, { trusted: true }) });
  }
}

/**
 * Run one delivered { jobId, step } event (called by jobConsumer). Returns undefined when the step
 * ran or the event was dropped, or an InvocationError (plain JSON at runtime) to ask for a retry.
 */
export async function runJobEvent(jobId: string, step: number): Promise<unknown> {
  const at = now();
  const claimed = await jobStore.claim(jobId, step, at, at - HEARTBEAT_STALE_S * 1000);
  if (claimed !== 1) {
    logSafe('jobs', 'event dropped: nothing to claim', { jobId, step });
    return undefined;
  }
  const row = await jobStore.get(jobId);
  if (!row) return undefined;

  const steps = registry.get(row.type);
  const def = steps?.[step];
  if (!steps || !def) {
    logWarn('jobs', 'unknown job type or step', { jobId, type: row.type, step });
    await jobStore.fail(jobId, JOB_UNKNOWN_TYPE_MESSAGE, now());
    return undefined;
  }

  const last = step === steps.length - 1;
  let saved: number;
  try {
    const ctx: JobStepContext<unknown, unknown> = {
      jobId,
      payload: JSON.parse(row.payloadJson) as unknown,
      state: row.stateJson === null ? undefined : (JSON.parse(row.stateJson) as unknown),
      step,
      attempt: row.attempt,
      progress: async (message: string, counts?: JobProgressCounts) => {
        await jobStore.touch(jobId, String(message).slice(0, MESSAGE_MAX_CHARS), now(), cleanCounts(counts));
      },
    };
    const state = await runInJob({ jobId, type: row.type, step, attempt: row.attempt }, () => def.run(ctx));
    // Saved before the next event exists, so a redelivered or next event always sees this state.
    saved = await jobStore.saveStep(jobId, step, state === undefined ? null : JSON.stringify(state), last ? 'done' : 'queued', now());
  } catch (e) {
    return onStepError(row, step, e);
  }
  if (saved !== 1) {
    logWarn('jobs', 'step result not saved: the job moved on', { jobId, step });
    return undefined;
  }
  if (!last) await push(jobId, step + 1);
  return undefined;
}

async function onStepError(row: JobRow, step: number, e: unknown): Promise<unknown> {
  const fields = { jobId: row.id, type: row.type, step, attempt: row.attempt, ...errorFields(e) };
  if (row.attempt < JOB_MAX_ATTEMPTS) {
    await jobStore.requeue(row.id, now());
    // attempt 1 waits the first delay, attempt 2 the second; any later attempt reuses the last one.
    const delays: readonly number[] = JOB_RETRY_DELAYS_S;
    const retryAfter = delays[row.attempt - 1] ?? JOB_RETRY_DELAYS_S[1];
    logWarn('jobs', 'step failed; retrying', { ...fields, retryAfter });
    return retryRequest(retryAfter, row.id, step);
  }
  const message = isKitUserError(e) ? e.message.slice(0, MESSAGE_MAX_CHARS) : JOB_FAILED_MESSAGE;
  logWarn('jobs', 'step failed; job failed', fields);
  await jobStore.fail(row.id, message, now());
  return undefined;
}

/**
 * The retry request a consumer returns (Forge docs: return, never throw, an InvocationError).
 * `retryData` must be set. Live on the Forge Node 22 wrapper (2026-12-04), a retry request
 * without it made wipeResultIfAsyncAndNotRetryRequest call Buffer.byteLength(undefined) and throw
 * ERR_INVALID_ARG_TYPE; the invocation then counted as a crash, so the platform retried on its own
 * schedule (16 s and 69 s) instead of retryAfter (30 s and 120 s). The data is ids only.
 */
function retryRequest(retryAfter: number, jobId: string, step: number): unknown {
  return new InvocationError({
    retryAfter,
    retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST,
    retryData: JSON.stringify({ jobId, step }),
  });
}

/** Re-queue stalled jobs, fail ones reaped too often; returns the number re-queued (contract C10). */
export async function reap(): Promise<number> {
  const at = now();
  const stale = await jobStore.findStale(
    at - HEARTBEAT_STALE_S * 1000,
    at - QUEUED_STALE_S * 1000,
    at - UNSTARTED_STALE_S * 1000,
    REAP_BATCH,
  );
  let requeued = 0;
  for (const row of stale) {
    if (row.reaped >= REAP_MAX_TIMES) {
      await jobStore.fail(row.id, JOB_FAILED_MESSAGE, at);
      logWarn('jobs', 'job failed after repeated reaps', { jobId: row.id, type: row.type, reaped: row.reaped });
      continue;
    }
    if ((await jobStore.markReaped(row.id, row.reaped, at)) !== 1) continue;
    requeued += 1;
    await push(row.id, row.step);
  }
  if (stale.length > 0) logSafe('jobs', 'reaper pass', { stale: stale.length, requeued });
  return requeued;
}

// How many queued or running rows findActiveJob reads before dropping stale ones. One person
// rarely has more than one or two of a type in flight; 10 leaves room for stale rows the reaper
// has not reached yet.
const ACTIVE_SCAN = 10;

/** The reaper's test (the same three cases as jobStore.findStale), for one row at time `at`. */
function isStale(row: JobRow, at: number): boolean {
  if (row.status === 'running') return row.heartbeatAt !== null && row.heartbeatAt < at - HEARTBEAT_STALE_S * 1000;
  if (row.status !== 'queued') return false;
  if (row.updatedAt < at - QUEUED_STALE_S * 1000) return true;
  return row.step === 0 && row.attempt === 0 && row.updatedAt < at - UNSTARTED_STALE_S * 1000;
}

/**
 * v0.3.1 (contract C21): the newest queued or running job of this type started by this owner, so a
 * page reload can reattach its progress bar. A job the reaper would call stale does not count.
 * `owner` must be `req.context.accountId` read in the resolver, never a value from the client
 * payload, or anyone could find another person's job. Null for a blank, "undefined" or "null"
 * owner, and when kit_job (or a column) is missing before the first migration. Never throws.
 */
export async function findActiveJob(type: string, owner: string): Promise<{ jobId: string } | null> {
  if (typeof type !== 'string' || type === '' || !isOwner(owner)) return null;
  try {
    const at = now();
    const rows = await jobStore.findActive(type, owner, ACTIVE_SCAN);
    const live = rows.filter((r) => !isStale(r, at)).sort((a, b) => b.createdAt - a.createdAt)[0];
    return live ? { jobId: live.id } : null;
  } catch (e) {
    logWarn('jobs', 'findActiveJob could not read kit_job', errorFields(e, { trusted: true }));
    return null;
  }
}

function isOwner(owner: unknown): owner is string {
  if (typeof owner !== 'string') return false;
  const v = owner.trim();
  return v !== '' && v !== 'undefined' && v !== 'null';
}
