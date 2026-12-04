// sc.unseed, "Remove sample data" (design 3.3, design 7): the kit deletes every Jira object it made under the seed
// tag (the sample project, its work items, the sample issues and comments), then the sc_* rows of both sample weeks
// go. Live rows stay. Deleting the sample's graph Documents belongs to WP-F3 (design 6.4), which waits on spike SC1.
import type { Store } from '../contracts';
import { BRAND } from '../brand';
import { failingRunsOfCause, utcDayOf } from '../engine/kinds';
import { idemKeyOf } from '../engine/replay';
import { kit } from '../kitAdapter';
import { SAMPLE_KEY_PREFIX } from './rewriteKeys';
import type { SettingsKvs } from '../settings';
import { oneMorePayload } from './weeks';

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
  // Before 2026-12-04 "Send one more failure" stored its build as 'live'. That row kept its idem key, so the same
  // build sent as sample data was a duplicate ("already sent") forever. Remove it with the sample.
  const legacyOneMore = `live:${idemKeyOf(oneMorePayload())}`;
  const rows = (await store.removeSource('weekA', [legacyOneMore])) + (await store.removeSource('weekB'));
  const runs = await store.runs({});
  for (const c of await store.causes()) {
    // A cause a live build keeps still carries the counts of the sample builds just removed ("42 failures · 3 repos"
    // over 1 build). Count again from the builds that remain.
    const failures = (await Promise.all(c.signatureHashes.map((h) => store.failures({ signatureHash: h })))).flat();
    const failing = failingRunsOfCause(runs, failures);
    if (failing.length === 0) {
      // Diagnostic (2026-12-04): a kept cause showed "0 failures" live after a Remove. Counts and statuses only.
      const byId = new Map(runs.map((r) => [r.id, r]));
      const statuses = failures.map((f) => byId.get(f.runId)?.status ?? 'missing');
      const sources = failures.map((f) => byId.get(f.runId)?.source ?? f.runId.split(':')[0]);
      console.warn(`[sc.unseed] kept cause with no failing runs: failures=${failures.length} statuses=${statuses.join(',')} sources=${sources.join(',')}`);
    }
    const counts = {
      failureCount: failing.length,
      repoCount: new Set(failing.map((r) => r.repo)).size,
      dayCount: new Set(failing.map((r) => utcDayOf(r.startedAt))).size,
    };
    if (counts.failureCount !== c.failureCount || counts.repoCount !== c.repoCount || counts.dayCount !== c.dayCount) {
      await store.upsertCause({ ...c, ...counts, firstSeenAt: failing[0]?.startedAt ?? c.firstSeenAt });
    }
    // Its sample issue is gone with the sample project, and Jira reuses the key for the next Bug filed there.
    // Forget it so the next load files it again.
    if (c.jiraKey?.startsWith(`${SAMPLE_KEY_PREFIX}-`)) await store.setJiraKey(c.id, null, 'failed');
  }
  await kv.delete(SEED_KEYS_KV);
  await kv.set(SEED_GEN_KV, (await seedGeneration(kv)) + 1);
  return { removed, rows };
}
