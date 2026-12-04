// Loads and removals of sample data take turns. A Remove while a load still runs (or retries) deleted SHOP under
// the load's issue creates, and a Load during a removal races the deletes, so a start while the other job is still
// queued or running gets that job back instead: the page shows its progress, and the next click starts fresh.
// The page's own button lock is lost on a reload; this check lives on the server, so it holds anyway.
import type { SettingsKvs } from '../settings';

/** The id of the last sample load or removal started on this site. */
export const SAMPLE_JOB_KV = 'sc:sample:job';

export type JobState = 'queued' | 'running' | 'done' | 'failed';

export interface SampleJobDeps {
  kv: SettingsKvs;
  /** The job's status, or null when it cannot be read (then it does not block). */
  status(jobId: string): Promise<JobState | null>;
}

export async function startSampleJob(deps: SampleJobDeps, enqueue: () => Promise<{ jobId: string }>): Promise<{ jobId: string }> {
  const last = (await deps.kv.get(SAMPLE_JOB_KV)) as { jobId?: unknown } | null | undefined;
  if (typeof last?.jobId === 'string') {
    const state = await deps.status(last.jobId).catch(() => null);
    if (state === 'queued' || state === 'running') return { jobId: last.jobId };
  }
  const started = await enqueue();
  await deps.kv.set(SAMPLE_JOB_KV, { jobId: started.jobId });
  return started;
}
