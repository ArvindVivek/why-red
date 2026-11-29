// Seeded work items (design 7). The sample branches name keys like SHOP-142, but the site numbers the seeded
// work items in its own order, so each branch key is rewritten to the real key at seed time. Pure functions.
import type { IngestPayload } from '../contracts';

/** The key the sample data was captured with (design 7: `ensureProject('SHOP', 'Shop (sample)', 'software')`). */
export const SAMPLE_KEY_PREFIX = 'SHOP';
const BRANCH_KEY = new RegExp(`\\b${SAMPLE_KEY_PREFIX}-(\\d+)(?:-([a-z0-9-]+))?`);

export interface SampleWorkItem {
  /** The key in the bundled data, for example "SHOP-142". */
  sampleKey: string;
  /** The kit seed key, for example "sc-wi-142" (design 7). */
  externalKey: string;
  /** "Coupon field", from the branch name. */
  summary: string;
}

function title(slug: string | undefined, sampleKey: string): string {
  if (!slug) return `Sample work item ${sampleKey}`;
  const words = slug.split('-').filter(Boolean).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Every work item the payloads' branches name, sorted by number. */
export function sampleWorkItems(payloads: IngestPayload[]): SampleWorkItem[] {
  const byKey = new Map<string, SampleWorkItem>();
  for (const p of payloads) {
    const m = BRANCH_KEY.exec(p.branch);
    if (!m) continue;
    const sampleKey = `${SAMPLE_KEY_PREFIX}-${m[1]}`;
    if (!byKey.has(sampleKey)) byKey.set(sampleKey, { sampleKey, externalKey: `sc-wi-${m[1]}`, summary: title(m[2], sampleKey) });
  }
  return [...byKey.values()].sort((a, b) => Number(a.sampleKey.slice(5)) - Number(b.sampleKey.slice(5)));
}

/**
 * Replaces the sample key in the branch with the real one ("feature/SHOP-142-coupon-field" becomes
 * "feature/SHOP-7-coupon-field"). Only the branch changes: the run id and idempotency key never include it, so a
 * rewritten payload is still the same build. A branch with no mapped key is left as it is.
 */
export function rewriteKeys(p: IngestPayload, realKeys: Record<string, string>): IngestPayload {
  const m = BRANCH_KEY.exec(p.branch);
  if (!m) return p;
  const real = realKeys[`${SAMPLE_KEY_PREFIX}-${m[1]}`];
  if (!real) return p;
  return { ...p, branch: p.branch.slice(0, m.index) + p.branch.slice(m.index).replace(`${SAMPLE_KEY_PREFIX}-${m[1]}`, real) };
}
