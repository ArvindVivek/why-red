// sc.evalOnSite, "Re-score on this site" (design 3.3, design 8). Replays the bundled week into a memory store (no
// Jira or graph writes), scores it with the same scorer as `npm run eval`, and records the run with kit runEval.
// Rules only: AI runs only inside processRun, the seed job or a person's paste (CLAUDE.md rule 8).
//
// Kit finding (l): runEval computes labelsHash and promptHash itself and keeps numeric metrics only, so the
// rules_hash, the frozen flag and the per-cause table cannot ride in its row. The page's EvalView is saved in KVS
// next to it, and the kit row stays the honest, rate-limited record.
import type { EvalView } from '../resolverContracts';
import { rulesOnlyCauseAi } from '../ai/rulesOnlyCauseAi';
import { replay } from '../engine/replay';
import { rulesHash } from '../engine/rulesHash';
import { score, toEvalView, type EvalScore } from '../eval/score';
import { kit } from '../kitAdapter';
import { loadWeek, type SampleWeek, type Week } from '../seed/weeks';
import type { SettingsKvs } from '../settings';
import { memoryStore } from '../store/memoryStore';

export const EVAL_ON_SITE_JOB = 'sc.evalOnSite';

export function evalSetId(week: Week): string {
  return `week${week}`;
}

export function evalViewKv(week: Week): string {
  return `sc:eval:${week}`;
}

/** Design 3.3: one on-site score per week per day. The kit's canRerun is the real gate. */
export function evalIdemKey(week: Week, nowMs: number): string {
  return `eval:${week}:${new Date(nowMs).toISOString().slice(0, 10)}`;
}

export interface EvalOnSiteDeps {
  kv: SettingsKvs;
  /** Whether rules_hash matches seed/FROZEN.json. False until the Dec 6 freeze. */
  frozen(): boolean;
  loadWeek?: (week: Week) => SampleWeek | null;
  now?: () => number;
}

/** Replays and scores one week. Pure apart from the memory store it makes. */
export async function scoreWeek(data: SampleWeek): Promise<{ score: EvalScore; causeOfRun: Map<string, string> }> {
  const out = await replay(data.payloads, rulesOnlyCauseAi(), memoryStore(), { source: data.source });
  const runs = await out.store.runs({});
  const failures = await out.store.failures({});
  const causes = (await out.store.causes()).filter((c) => c.signatureHashes.length > 0);
  const s = score({
    truth: data.truth, runs, failures, causes, actions: out.actions, verdicts: out.verdicts, aiCalls: 0, aiCostUsd: 0,
  });
  // One predicted cause per red build (its first failure's cause), for the kit's per-item record.
  const causeOfHash = new Map<string, string>();
  for (const c of causes) for (const h of c.signatureHashes) if (!causeOfHash.has(h)) causeOfHash.set(h, c.id);
  const runIdOf = new Map(runs.map((r) => [r.id, r.runId]));
  const causeOfRun = new Map<string, string>();
  for (const f of failures) {
    const runId = runIdOf.get(f.runId);
    const cause = causeOfHash.get(f.signatureHash);
    if (runId !== undefined && cause !== undefined && !causeOfRun.has(runId)) causeOfRun.set(runId, cause);
  }
  return { score: s, causeOfRun };
}

export async function runEvalOnSite(week: Week, deps: EvalOnSiteDeps): Promise<EvalView> {
  const data = (deps.loadWeek ?? loadWeek)(week);
  if (!data) throw new Error(`eval: week ${week} is not bundled yet`);
  const { score: s, causeOfRun } = await scoreWeek(data);
  const items = Object.entries(data.truth.failures).map(([runId, cause]) => ({ input: runId, label: cause }));
  // The grouping score is set-level and was computed over every failure above; the scorer reports it.
  const numeric: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.metrics)) if (typeof v === 'number') numeric[k] = v;
  const result = await kit().runEval(evalSetId(week), items, async (runId) => causeOfRun.get(runId) ?? 'unassigned',
    () => numeric);
  const view = toEvalView(s, { rulesHash: rulesHash(), frozen: deps.frozen(), ranAt: result.ranAt, onSite: true });
  await deps.kv.set(evalViewKv(week), view);
  return view;
}

/** The page's on-site score for a week, or null before the first "Re-score on this site". */
export async function onSiteEval(kv: SettingsKvs, week: Week): Promise<EvalView | null> {
  const v = await kv.get(evalViewKv(week));
  return v && typeof v === 'object' ? (v as EvalView) : null;
}

export function registerEvalOnSite(deps: EvalOnSiteDeps): void {
  kit().defineJob<{ week: Week }, EvalView>(EVAL_ON_SITE_JOB, [
    {
      name: 'Scoring the sample week',
      async run(ctx) {
        await ctx.progress('Replaying the sample builds and scoring them.');
        return runEvalOnSite(ctx.payload.week, deps);
      },
    },
  ]);
}
