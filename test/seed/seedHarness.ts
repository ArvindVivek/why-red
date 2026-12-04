// Shared setup for the WP-F8 tests: the Jira fake from test/jira plus the kit seed calls (ensureProject, removeAll),
// the fake job runner, an in-memory KVS and the seed jobs registered against a memory store.
import type { Store } from '../../src/contracts';
import type { KitRuntime } from '../../src/kitAdapter';
import { setKitRuntime } from '../../src/kitAdapter';
import { rulesOnlyCauseAi } from '../../src/ai/rulesOnlyCauseAi';
import { registerProcessRun } from '../../src/jobs/processRun';
import { registerSeedJobs, SEED_JOB, type SeedPayload } from '../../src/seed/seedJob';
import type { SampleWeek, Week } from '../../src/seed/weeks';
import { DEFAULT_SETTINGS, type AppSettings, type SettingsKvs } from '../../src/settings';
import { memoryStore } from '../../src/store/memoryStore';
import { makeFakeKit } from '../jira/fakeStore';
import { makeFakeJobs } from '../jobs/fakeJobs';

/** The account id the harness seeds as (the person who clicked "Load sample week"). */
export const SEED_LEAD = 'acct-lead-1';

export function memoryKv():SettingsKvs & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async get(key) { return data.get(key); },
    async set(key, value) {
      // Like Forge KVS, which answers BAD_REQUEST: a null or missing value is an error, not a way to clear a key.
      if (value === null || value === undefined) throw new Error(`kvs.set(${key}): BAD_REQUEST, value is ${String(value)}`);
      data.set(key, JSON.parse(JSON.stringify(value)) as unknown);
    },
    async delete(key) { data.delete(key); },
  };
}

export function seedHarness(
  opts: { settings?: AppSettings; loadWeek?: (w: Week) => SampleWeek | null; store?: Store } = {},
) {
  // A test may pass sqlStore over node:sqlite to count the SQL a Load costs (test/seed/sqlCost.test.ts).
  const store = opts.store ?? memoryStore();
  const kv = memoryKv();
  const jira = makeFakeKit();
  const jobs = makeFakeJobs();
  const projects: string[] = [];
  const removals: string[] = [];
  /** The lead account id of every ensureProject call. */
  const leads: string[] = [];
  const seedKit: Partial<KitRuntime> = {
    async ensureProject(key, _name, _type, leadAccountId) {
      leads.push(leadAccountId);
      if (!projects.includes(key)) projects.push(key);
      return { id: '10000', key };
    },
    async removeAll(tag) {
      removals.push(tag);
      const removed = jira.kitState.issues.size + jira.kitState.comments.size + projects.length;
      jira.kitState.issues.clear();
      jira.kitState.comments.clear();
      projects.length = 0;
      return { removed };
    },
  };
  setKitRuntime({ ...jira.runtime, ...jobs.runtime, ...seedKit });
  const settings = opts.settings ?? DEFAULT_SETTINGS;
  const deps = {
    getStore: async () => store, getSettings: async () => settings, getCauseAi: () => rulesOnlyCauseAi(),
  };
  registerProcessRun(deps);
  registerSeedJobs({ ...deps, kv, loadWeek: opts.loadWeek });

  /** Runs sc.seed for a week as a fresh job, the way a load after the idempotency window would. */
  async function seed(week: Week = 'A', idemKey = `seed:${week}:${jobs.jobs.length}`): Promise<string> {
    const payload: SeedPayload = { week, lead: SEED_LEAD };
    const { jobId } = await jobs.runtime.enqueue!(SEED_JOB, payload, idemKey);
    await jobs.run(jobId);
    return jobId;
  }
  return { store, kv, jira, jobs, projects, removals, leads, seed };
}
