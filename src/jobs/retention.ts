// The daily retention trigger (design 3.3, design 9): live runs, their failures and verdicts older than 30 days
// are deleted; causes stay, with their counts. Sample runs are never touched (Remove sample data does that), and
// expired rate and AI-cap counters are swept. A scheduled trigger must never throw, so errors are logged only.
import { RETENTION_DAYS } from '../engine';
import { BRAND } from '../brand';
import type { SqlStore } from '../store/sqlStore';

const DAY_MS = 86_400_000;

export interface RetentionResult { runsRemoved: number; countersRemoved: number }

export function makeRetention(
  getStore: () => Promise<Pick<SqlStore, 'removeLiveBefore' | 'removeExpiredCounters'>>,
  deps: { now?: () => number } = {},
): () => Promise<RetentionResult> {
  const now = deps.now ?? Date.now;
  return async () => {
    try {
      const store = await getStore();
      const runsRemoved = await store.removeLiveBefore(new Date(now() - RETENTION_DAYS * DAY_MS).toISOString());
      const countersRemoved = await store.removeExpiredCounters();
      return { runsRemoved, countersRemoved };
    } catch (e) {
      console.error(`[${BRAND.slug}] retention failed`, e);
      return { runsRemoved: 0, countersRemoved: 0 };
    }
  };
}
