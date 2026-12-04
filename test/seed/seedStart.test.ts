// Live bring-up, 2026-12-04: a job step has no user, so asUser there fails (401 AUTH_TYPE_UNAVAILABLE). Since kit
// v0.2.0, ensureProject takes the lead's account id, which the resolver reads and the seed payload carries to step 1.
import { afterEach, describe, expect, it } from 'vitest';
import { setKitRuntime } from '../../src/kitAdapter';
import { SAMPLE_KEY_PREFIX } from '../../src/seed/rewriteKeys';
import { SEED_LEAD, seedHarness } from './seedHarness';

afterEach(() => setKitRuntime(null));

describe('seed step 1', () => {
  it('makes the sample project with the clicker from the payload as its lead', async () => {
    const h = seedHarness();
    await h.seed('A');
    expect(h.projects).toEqual([SAMPLE_KEY_PREFIX]);
    expect(h.leads).toEqual([SEED_LEAD]);
  });
});
