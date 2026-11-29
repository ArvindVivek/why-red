// Job registration (build-plan 4.1, lead-owned). Each package exports one register function that calls the
// kit's defineJob with the job types in design 3.3. Until those packages land, this registers nothing.
//   registerProcessRun()  from src/jobs/processRun.ts   (WP-F1)  -> sc.processRun
//   registerGraphSync()   from src/graph/sync.ts        (WP-F3)  -> sc.graphSync
//   registerSeedJobs()    from src/seed/seedJob.ts      (WP-F8)  -> sc.seed, sc.unseed
//   registerEvalOnSite()  from src/jobs/evalOnSite.ts   (WP-F8)  -> sc.evalOnSite
export const JOB_TYPES = ['sc.processRun', 'sc.graphSync', 'sc.seed', 'sc.unseed', 'sc.evalOnSite'] as const;
export type JobType = (typeof JOB_TYPES)[number];

let registered = false;

export function registerAllJobs(): void {
  if (registered) return;
  registered = true;
}
