// Runs code as if it were inside a kit job step (v0.1.1), for tests and local eval scripts.
// The smart tier, the 120 s attempt timeout and the job id in trace rows all depend on the job
// context that the job runner sets around each step; this sets the same context without a queue.
// It never loads vitest or a Forge package, so it works under useNodeRuntime() in plain Node.
//
//   import { runInJob } from './kit/testing/job';
//   const r = await runInJob({ type: 'st.test' }, () => judgeChange(input));
//
// Same signature as the kit's internal runInJob (src/internal/context), so a deep import can be
// swapped for this one with no other change; every context field here is optional.
import { runInJob as runInJobContext, type JobContextInfo } from '../internal/context';

export type { JobContextInfo };

/** The context runInJob uses for any field left out: the first try of step 0 of job 'test-job'. */
export const DEFAULT_TEST_JOB: Readonly<JobContextInfo> = { jobId: 'test-job', type: 'test', step: 0, attempt: 1 };

/** Runs `fn` inside a job step context. Fields left out of `ctx` come from DEFAULT_TEST_JOB. */
export function runInJob<T>(ctx: Partial<JobContextInfo>, fn: () => Promise<T>): Promise<T> {
  return runInJobContext({ ...DEFAULT_TEST_JOB, ...ctx }, fn);
}
