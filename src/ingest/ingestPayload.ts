// The one ingest path (CLAUDE.md rule 6): the web trigger, the seeder and "Send one more failure" all call
// ingestPayload. It stores the run row first, so a duplicate is caught at once (409, no second row), then either
// enqueues sc.processRun (live posts and "one more") or runs processRun inline (the seed job, already in a step).
// Both paths survive a crash between the insert and the processing: the queued job reprocesses its run on every
// try, and an inline retry reprocesses stored runs (IngestDeps.inline.retry).
import type { CauseAI, IngestPayload, RunRecord, RunSource, Store } from '../contracts';
import { extractFailures, processRun, runRecordOf, type ProcessResult } from '../engine';
import { kit } from '../kitAdapter';

export const PROCESS_RUN_JOB = 'sc.processRun';

/** What sc.processRun reads back from kit_job. The log tail lives here and in no table (design 9). */
export interface ProcessRunPayload {
  run: RunRecord;
  payload: IngestPayload;
}

export interface IngestDeps {
  store: Store;
  /** Wall clock in ms, for a live run's receivedAt. Sample runs keep their event time. */
  now?: () => number;
  /**
   * Set by the seed job: run processRun here, in its step, instead of enqueuing a job per run. `retry` is set when
   * the step runs again after a failure: a stored run is then processed again, because the failed try may have
   * crashed between storing it and processing it. Processing a stored run again gives the same rows (rules are
   * pure functions of stored rows, and the create guard files each issue once), so the step is idempotent.
   */
  inline?: { ai: CauseAI; retry?: boolean };
}

export type IngestOutcome =
  | { status: 'queued'; runId: string; jobId: string }
  | { status: 'processed'; runId: string; result: ProcessResult }
  | { status: 'duplicate'; runId: string };

export function processRunIdemKey(runId: string): string {
  return `run:${runId}`;
}

/**
 * The run row is already stored when processRun runs, and the engine's processRun inserts it itself (and stops on
 * a duplicate). This store reports that one row as newly inserted, so the engine processes the run it was given.
 * It adopts the row only while it still exists: the queue can hold the job for minutes, and a "Remove sample data"
 * in between deletes the run. Adopting it then wrote failures for a run that was gone, and those orphan failures
 * kept a cause alive with "0 failures" through the next Remove (seen live 2026-12-04).
 */
export function adoptingStore(store: Store, runId: string): Store {
  const insertRun: Store['insertRun'] = async (r) => {
    if (r.id !== runId) return store.insertRun(r);
    const still = await store.runs({ repo: r.repo, branch: r.branch, since: r.startedAt });
    return { inserted: still.some((x) => x.id === runId) };
  };
  // A proxy, not a spread, so a store whose methods live on a prototype keeps them.
  return new Proxy(store, {
    get: (target, name, receiver) => (name === 'insertRun' ? insertRun : Reflect.get(target, name, receiver)),
  });
}

export async function ingestPayload(p: IngestPayload, source: RunSource, deps: IngestDeps): Promise<IngestOutcome> {
  const now = deps.now ?? Date.now;
  const record = runRecordOf(p, source);
  const run: RunRecord = source === 'live' ? { ...record, receivedAt: new Date(now()).toISOString() } : record;
  const { inserted } = await deps.store.insertRun(run);

  if (deps.inline) {
    // A first try skips a stored run, so a second load processes nothing. The stored row is used as is.
    if (!inserted && deps.inline.retry !== true) return { status: 'duplicate', runId: run.id };
    const result = await processRun(adoptingStore(deps.store, run.id), deps.inline.ai, run, extractFailures(p));
    return { status: 'processed', runId: run.id, result };
  }

  // Enqueued on a duplicate too: the kit dedupes by `run:{id}`, so this returns the existing job, and a post
  // whose first enqueue failed after the insert still gets processed when the CI retries it.
  const body: ProcessRunPayload = { run, payload: p };
  const { jobId } = await kit().enqueue(PROCESS_RUN_JOB, body, processRunIdemKey(run.id));
  return inserted ? { status: 'queued', runId: run.id, jobId } : { status: 'duplicate', runId: run.id };
}
