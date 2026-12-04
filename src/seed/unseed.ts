// sc.unseed, "Remove sample data" (design 3.3, design 7): the kit deletes every Jira object it made under the seed
// tag (the sample project, its work items, the sample issues and comments), then the sc_* rows of both sample weeks
// go. Live rows stay. Deleting the sample's graph Documents belongs to WP-F3 (design 6.4), which waits on spike SC1.
import type { Store } from '../contracts';
import { BRAND } from '../brand';
import { kit } from '../kitAdapter';
import { SAMPLE_KEY_PREFIX } from './rewriteKeys';
import type { SettingsKvs } from '../settings';

export const UNSEED_JOB = 'sc.unseed';
/**
 * Bumped on every removal. The seed job's idempotency key carries it, so "Load sample week" works again after
 * "Remove sample data" while a second click before then is still the same job.
 */
export const SEED_GEN_KV = 'sc:seed:gen';
/** Where the seed job records the real work item keys, so "Send one more failure" rewrites its branch the same way. */
export const SEED_KEYS_KV = 'sc:seed:keys';

export async function seedGeneration(kv: SettingsKvs): Promise<number> {
  const n = await kv.get(SEED_GEN_KV);
  return typeof n === 'number' ? n : 0;
}

/**
 * One removal per seed generation: a double click on "Remove" is the same job, and the generation bump at the end
 * of the job lets the next removal (after another load) run.
 */
export async function unseedIdemKey(kv: SettingsKvs): Promise<string> {
  return `unseed:${await seedGeneration(kv)}`;
}

export async function runUnseed(store: Store, kv: SettingsKvs): Promise<{ removed: number; rows: number }> {
  const { removed } = await kit().removeAll(BRAND.seedTag);
  const rows = (await store.removeSource('weekA')) + (await store.removeSource('weekB'));
  // A live build (such as "Send one more failure") keeps its cause, but that cause's sample issue is gone with the
  // sample project, and Jira reuses the key for the next Bug filed there. Forget it so the next load files it again.
  for (const c of await store.causes()) {
    if (c.jiraKey?.startsWith(`${SAMPLE_KEY_PREFIX}-`)) await store.setJiraKey(c.id, null, 'failed');
  }
  await kv.delete(SEED_KEYS_KV);
  await kv.set(SEED_GEN_KV, (await seedGeneration(kv)) + 1);
  return { removed, rows };
}
