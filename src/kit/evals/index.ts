// kit/evals (contract C12): score an AI feature against labeled items and keep an honest record.
import { kvs } from '@forge/kvs';
import { withLock } from '../caps';
import { EVAL_CONCURRENCY, EVAL_MARKER_TTL_DAYS, EVAL_RUNS_PER_DAY } from '../config';
import { now, utcDay } from '../internal/clock';
import { withEvalCollector } from '../internal/context';
import { canonicalJson, newId, sha256Hex } from '../internal/hash';
import { logSafe } from '../internal/log';
import { fromSqlDate, toSqlDate } from '../internal/sql';
import type { EvalResult, Scorer } from '../types';
import { evalStore, type EvalRow } from './store';

export type { EvalResult };

/** The KVS key that counts a set's runs for one UTC day. KVS is per installation, so this is per site. */
function markerKey(setId: string, ms: number): string {
  return `eval:${setId}:${utcDay(ms)}`;
}

/** Run fn over items with at most `limit` in flight; results keep the item order. */
async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Count one run against today's allowance. The read-modify-write is serialized by the kit lock. */
async function markRun(setId: string, ms: number): Promise<void> {
  const key = markerKey(setId, ms);
  await withLock(`eval:${setId}`, async () => {
    const count = (await kvs.get<number>(key)) ?? 0;
    await kvs.set(key, count + 1, { ttl: { value: EVAL_MARKER_TTL_DAYS, unit: 'DAYS' } });
  });
}

export async function runEval<I, L>(
  setId: string,
  items: { input: I; label: L }[],
  run: (i: I) => Promise<L>,
  score: Scorer<L>,
): Promise<EvalResult> {
  const startedAt = now();
  let errors = 0;
  const { value: pairs, collector } = await withEvalCollector(() =>
    mapLimited(items, EVAL_CONCURRENCY, async (item) => {
      try {
        return { predicted: await run(item.input), label: item.label };
      } catch {
        // The error text can carry content, so only the count is kept (CLAUDE.md rule 2).
        errors += 1;
        return { predicted: null, label: item.label };
      }
    }),
  );

  // The kit's own numbers go last so a scorer cannot overwrite them.
  const metrics: Record<string, number> = {
    ...score(pairs),
    n: items.length,
    errors,
    ai_calls: collector.aiCalls,
    cached_calls: collector.cachedCalls,
    cost_usd: collector.costUsd,
  };
  const labelsHash = sha256Hex(canonicalJson(items.map((item) => item.label)));
  const promptHash = sha256Hex(canonicalJson([...collector.promptHashes].sort()));

  const finishedAt = now();
  const row: EvalRow = {
    id: newId(),
    set_id: setId,
    n: items.length,
    metrics_json: JSON.stringify(metrics),
    labels_hash: labelsHash,
    prompt_hash: promptHash,
    ms: finishedAt - startedAt,
    ran_at: toSqlDate(finishedAt),
  };
  await evalStore.insert(row);
  await markRun(setId, finishedAt);
  logSafe('evals', 'eval run recorded', { setId, n: items.length, errors });

  return { setId, n: items.length, metrics, labelsHash, promptHash, ranAt: new Date(finishedAt).toISOString() };
}

export async function lastEval(setId: string): Promise<EvalResult | null> {
  const row = await evalStore.latest(setId);
  if (!row) return null;
  return {
    setId: row.set_id,
    n: row.n,
    metrics: JSON.parse(row.metrics_json) as Record<string, number>,
    labelsHash: row.labels_hash,
    promptHash: row.prompt_hash,
    ranAt: new Date(fromSqlDate(row.ran_at)).toISOString(),
  };
}

/** True while this site has runs left for the set today: the first run plus one re-run (C12). */
export async function canRerun(setId: string): Promise<boolean> {
  const count = (await kvs.get<number>(markerKey(setId, now()))) ?? 0;
  return count < EVAL_RUNS_PER_DAY;
}
