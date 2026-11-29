// kit/evals (contract C12): score an AI feature against labeled items and keep an honest record.
import { kvs } from '../internal/runtime';
import { withLock } from '../caps';
import { appConfig } from '../app-config';
import { EVAL_CONCURRENCY, EVAL_MARKER_TTL_DAYS } from '../config';
import { now, utcDay } from '../internal/clock';
import { withEvalCollector } from '../internal/context';
import { labelsHash as computeLabelsHash, newId, promptHash as computePromptHash } from '../internal/hash';
import { logSafe } from '../internal/log';
import { fromSqlDate, toSqlDate } from '../internal/sql';
import type { EvalResult, Scorer } from '../types';
import { evalStore, type EvalRow } from './store';

export type { EvalResult };

/** What runEval and lastEval return: the frozen EvalResult plus the run's string metadata. */
export type EvalRun = EvalResult & { meta: Record<string, string> };

export interface EvalOptions {
  /** Replaces the computed labelsHash, for a set whose labels live outside the items. */
  labelsHash?: string;
  /** Replaces the hash the kit computed from the prompts the run used. */
  promptHash?: string;
  /** String notes stored with the run, such as a dataset version. Non-string values are dropped. */
  meta?: Record<string, string>;
}

/** Keep only string values, and log how many were dropped (a count, never the values). */
function cleanMeta(meta: Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  let dropped = 0;
  for (const [k, v] of Object.entries(meta ?? {})) {
    if (typeof v === 'string') out[k] = v;
    else dropped += 1;
  }
  if (dropped > 0) logSafe('evals', 'dropped non-string meta entries', { dropped });
  return out;
}

function parseMeta(json: string | null | undefined): Record<string, string> {
  if (!json) return {};
  try {
    return cleanMeta(JSON.parse(json) as Record<string, unknown>);
  } catch {
    return {};
  }
}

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
  options?: EvalOptions,
): Promise<EvalRun> {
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
  const labelsHash = options?.labelsHash ?? computeLabelsHash(items.map((item) => item.label));
  const promptHash = options?.promptHash ?? computePromptHash(collector.promptHashes);
  const meta = cleanMeta(options?.meta);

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
    meta_json: JSON.stringify(meta),
  };
  await evalStore.insert(row);
  await markRun(setId, finishedAt);
  logSafe('evals', 'eval run recorded', { setId, n: items.length, errors });

  return { setId, n: items.length, metrics, labelsHash, promptHash, ranAt: new Date(finishedAt).toISOString(), meta };
}

export async function lastEval(setId: string): Promise<EvalRun | null> {
  const row = await evalStore.latest(setId);
  if (!row) return null;
  return {
    setId: row.set_id,
    n: row.n,
    metrics: JSON.parse(row.metrics_json) as Record<string, number>,
    labelsHash: row.labels_hash,
    promptHash: row.prompt_hash,
    ranAt: new Date(fromSqlDate(row.ran_at)).toISOString(),
    meta: parseMeta(row.meta_json),
  };
}

/** True while this site has runs left for the set today: appConfig().evalRerunsPerDay runs (C12, C17). */
export async function canRerun(setId: string): Promise<boolean> {
  const count = (await kvs.get<number>(markerKey(setId, now()))) ?? 0;
  return count < appConfig().evalRerunsPerDay;
}
