// Job registration (build-plan 4.1, lead-owned). Each package exports one register function that calls the
// kit's defineJob with the job types in design 3.3. A package not built yet registers nothing.
//   registerProcessRun()  from src/jobs/processRun.ts   (WP-F1)  -> sc.processRun
//   registerGraphSync()   from src/graph/sync.ts        (WP-F3)  -> sc.graphSync
//   registerSeedJobs()    from src/seed/seedJob.ts      (WP-F8)  -> sc.seed, sc.unseed
//   registerEvalOnSite()  from src/jobs/evalOnSite.ts   (WP-F8)  -> sc.evalOnSite
import { registerGraphSync } from '../graph/sync';
import { registerSeedJobs } from '../seed/seedJob';
import { causeAiFor, forgeSettingsKvs, loadSettings } from '../settings';
import { getStore, graphSyncDeps, requestSearchSync } from '../wiring';
import { registerEvalOnSite } from './evalOnSite';
import { registerProcessRun } from './processRun';

export const JOB_TYPES = ['sc.processRun', 'sc.graphSync', 'sc.seed', 'sc.unseed', 'sc.evalOnSite'] as const;
export type JobType = (typeof JOB_TYPES)[number];

let registered = false;

export function registerAllJobs(): void {
  if (registered) return;
  registered = true;
  registerProcessRun({ getStore, getSettings: () => loadSettings(), getCauseAi: causeAiFor, onCausesChanged: requestSearchSync });
  registerSeedJobs({
    getStore, getSettings: () => loadSettings(), getCauseAi: causeAiFor, kv: forgeSettingsKvs(), onCausesChanged: requestSearchSync,
  });
  registerGraphSync(graphSyncDeps());
  // seed/FROZEN.json does not exist before the Dec 6 freeze; `npm run freeze` is when this compares rules_hash.
  registerEvalOnSite({ frozen: () => false });
}
