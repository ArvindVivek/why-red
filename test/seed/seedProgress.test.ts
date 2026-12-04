// The job box's top line is the job's own message (src/kit/ui/JobProgress.tsx), and the kit never shows a step's
// name. A step that reported nothing left a blank band above "Step 1 of 12" (seen live 2026-12-04), so every
// sample-data step reports what it is doing before it starts.
import { afterEach, describe, expect, it } from 'vitest';
import type { JobStep } from '../../src/kit';
import { setKitRuntime } from '../../src/kitAdapter';
import { rulesOnlyCauseAi } from '../../src/ai/rulesOnlyCauseAi';
import { registerProcessRun } from '../../src/jobs/processRun';
import { registerSeedJobs, SEED_JOB } from '../../src/seed/seedJob';
import { UNSEED_JOB } from '../../src/seed/unseed';
import { DEFAULT_SETTINGS } from '../../src/settings';
import { memoryStore } from '../../src/store/memoryStore';
import { makeFakeKit } from '../jira/fakeStore';
import { makeFakeJobs } from '../jobs/fakeJobs';
import { memoryKv, SEED_LEAD } from './seedHarness';

afterEach(() => setKitRuntime(null));

describe('sample-data job messages', () => {
  it('every step of a load and a removal reports a message before its work, so the top line is never blank', async () => {
    const store = memoryStore();
    const jira = makeFakeKit();
    const jobs = makeFakeJobs();
    setKitRuntime({ ...jira.runtime, ...jobs.runtime, async ensureProject(key) { return { id: '10000', key }; },
      async removeAll() { return { removed: 0 }; } });
    const deps = { getStore: async () => store, getSettings: async () => DEFAULT_SETTINGS, getCauseAi: () => rulesOnlyCauseAi() };
    registerProcessRun(deps);
    registerSeedJobs({ ...deps, kv: memoryKv() });

    for (const [type, payload] of [[SEED_JOB, { week: 'A', lead: SEED_LEAD }], [UNSEED_JOB, {}]] as const) {
      const steps = jobs.types.get(type) as JobStep<unknown, unknown>[];
      let state: unknown;
      for (let step = 0; step < steps.length; step++) {
        const messages: string[] = [];
        state = await steps[step].run({
          jobId: type, payload, state, step, attempt: 1,
          progress: async (m: string) => { messages.push(m); },
        } as never);
        expect(messages[0], `${type} step ${step + 1}`).toMatch(/\S/);
      }
    }
  });
});
