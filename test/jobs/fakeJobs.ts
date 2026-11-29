// A stand-in for the kit's job runner: defineJob keeps the steps, enqueue dedupes by idempotency key like
// kit_job's UNIQUE idem_key (and stores the payload through JSON, as kit_job does), and run() plays the steps in
// order the way the queue consumer would.
import type { JobStep } from '../../src/kit';
import type { KitRuntime } from '../../src/kitAdapter';

export interface FakeJob { id: string; type: string; payload: unknown; idemKey: string; state?: unknown; done: boolean }

export function makeFakeJobs() {
  const types = new Map<string, JobStep<unknown, unknown>[]>();
  const jobs: FakeJob[] = [];
  const runtime: Partial<KitRuntime> = {
    defineJob(type, steps) {
      types.set(type, steps as JobStep<unknown, unknown>[]);
    },
    async enqueue(type, payload, idemKey) {
      if (!types.has(type)) throw new Error(`job type ${type} is not defined`);
      const found = jobs.find((j) => j.idemKey === idemKey);
      if (found) return { jobId: found.id };
      const job: FakeJob = { id: `job-${jobs.length + 1}`, type, payload: JSON.parse(JSON.stringify(payload)), idemKey, done: false };
      jobs.push(job);
      return { jobId: job.id };
    },
  };
  /** `failAtStep` kills the job before that step; `fromStep` resumes there with the stored state (a retry). */
  async function run(jobId: string, opts: { failAtStep?: number; fromStep?: number } = {}): Promise<unknown> {
    const job = jobs.find((j) => j.id === jobId);
    if (!job) throw new Error(`no job ${jobId}`);
    const steps = types.get(job.type) ?? [];
    for (let step = opts.fromStep ?? 0; step < steps.length; step++) {
      if (opts.failAtStep === step) throw new Error(`step ${step} killed`);
      job.state = await steps[step].run({
        jobId, payload: job.payload, state: job.state, step, attempt: 1, progress: async () => undefined,
      });
      job.state = JSON.parse(JSON.stringify(job.state ?? null)) ?? undefined;
    }
    job.done = true;
    return job.state;
  }
  async function runAll(): Promise<void> {
    for (const j of jobs) if (!j.done) await run(j.id);
  }
  return { runtime, jobs, types, run, runAll };
}
