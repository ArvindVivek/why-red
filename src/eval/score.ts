// Eval scoring (design 8). Pure: it reads the rows a replay left behind and the frozen truth file, and returns
// numbers. Items are failure rows; each takes its true cause from its run, as the truth file labels runs.
import type { Cause, FailureRecord, IssueAction, RunRecord, Verdict } from '../contracts';
import type { EvalView } from '../resolverContracts';
import { perTestCount } from '../engine/baseline';

export interface Truth {
  week: string;
  /** One key per failed run (its runId); every failure of that run belongs to that true cause. */
  failures: Record<string, string>;
  runs: Record<string, { introducedByBranch: Record<string, boolean> }>;
  expected: { causes: number; issues: number; banners: number };
}

export interface ScoreInput {
  truth: Truth;
  runs: RunRecord[];
  failures: FailureRecord[];
  causes: Cause[];
  actions: IssueAction[];
  /** Every verdict the replay emitted, in order; a run's last one is the verdict it ended with. */
  verdicts: Verdict[];
  aiCalls: number;
  aiCostUsd: number;
}

export interface GroupingScore {
  precision: number; recall: number; causesFound: number; causesTotal: number; groups: number;
}

export interface PerCauseRow { trueCause: string; predicted: string; failures: number; purity: number }

export interface EvalScore {
  week: string;
  metrics: GroupingScore & {
    redBuilds: number; issues: number; banners: number; perTest: number;
    wrongNotYours: number; notYoursCoverage: number; aiCalls: number; aiCostUsd: number;
  };
  expected: Truth['expected'];
  baselines: { exactSignature: GroupingScore; perTest: GroupingScore };
  perCause: PerCauseRow[];
  /** Runs whose "Not your change" the truth says was wrong (must stay empty). */
  wrongNotYoursRuns: string[];
}

/** Design 8: a true cause is found when one predicted cause holds this share of its failures... */
export const FOUND_SHARE = 0.8;
/** ...at this purity or better. */
export const FOUND_PURITY = 0.8;

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const pairs = (n: number): number => (n * (n - 1)) / 2;

interface Item { truth: string; predicted: string }

function count<K>(map: Map<K, number>, key: K): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

/** Pairwise precision and recall plus causes found, for any way of labeling the items. */
export function scoreGrouping(items: Item[]): GroupingScore & { perCause: PerCauseRow[] } {
  const cell = new Map<string, number>(); // `${predicted}\u0000${truth}`
  const byPred = new Map<string, number>();
  const byTruth = new Map<string, number>();
  for (const it of items) {
    count(cell, `${it.predicted}\u0000${it.truth}`);
    count(byPred, it.predicted);
    count(byTruth, it.truth);
  }
  let together = 0;
  for (const n of cell.values()) together += pairs(n);
  let predPairs = 0;
  for (const n of byPred.values()) predPairs += pairs(n);
  let truthPairs = 0;
  for (const n of byTruth.values()) truthPairs += pairs(n);

  const perCause: PerCauseRow[] = [];
  let found = 0;
  for (const t of [...byTruth.keys()].sort(cmp)) {
    const total = byTruth.get(t) ?? 0;
    let best: { p: string; n: number } | null = null;
    for (const p of [...byPred.keys()].sort(cmp)) {
      const n = cell.get(`${p}\u0000${t}`) ?? 0;
      if (n > 0 && (best === null || n > best.n)) best = { p, n };
    }
    if (!best) continue;
    const purity = best.n / (byPred.get(best.p) ?? 1);
    if (best.n / total >= FOUND_SHARE && purity >= FOUND_PURITY) found += 1;
    perCause.push({ trueCause: t, predicted: best.p, failures: total, purity });
  }
  return {
    // With no pair to judge there is nothing wrong (precision) or missed (recall).
    precision: predPairs === 0 ? 1 : together / predPairs,
    recall: truthPairs === 0 ? 1 : together / truthPairs,
    causesFound: found, causesTotal: byTruth.size, groups: byPred.size, perCause,
  };
}

export function score(input: ScoreInput): EvalScore {
  const { truth } = input;
  const runById = new Map(input.runs.map((r) => [r.id, r]));
  const causeOf = new Map<string, string>();
  for (const c of input.causes) for (const h of c.signatureHashes) if (!causeOf.has(h)) causeOf.set(h, c.id);

  const labeled = input.failures
    .map((f) => ({ f, run: runById.get(f.runId) }))
    .filter((x): x is { f: FailureRecord; run: RunRecord } =>
      x.run !== undefined && truth.failures[x.run.runId] !== undefined);
  const truthOf = (x: { run: RunRecord }): string => truth.failures[x.run.runId];
  const main = scoreGrouping(labeled.map((x) => ({
    truth: truthOf(x), predicted: causeOf.get(x.f.signatureHash) ?? `unassigned:${x.f.signatureHash}`,
  })));
  const exactSignature = scoreGrouping(labeled.map((x) => ({ truth: truthOf(x), predicted: x.f.signatureHash })));
  // Same key as perTestCount: one issue per (repo, test), or per (repo, job) when the failure names no test.
  const perTest = scoreGrouping(labeled.map((x) => ({
    truth: truthOf(x),
    predicted: x.f.testName === null ? `job\u0000${x.run.repo}\u0000${x.run.job}`
      : `test\u0000${x.run.repo}\u0000${x.f.testName}`,
  })));

  const created = new Set(input.actions.filter((a) => a.type === 'create').map((a) => a.causeId));
  const bannered = new Set(input.actions.filter((a) => a.type === 'banner').map((a) => a.causeId));
  // A banner counts for an outage that never needed an issue; an outage that later got one counts as an issue.
  const banners = [...bannered].filter((id) => !created.has(id)).length;

  const finalByRun = new Map<string, Verdict>();
  const everNotYours = new Set<string>();
  for (const v of input.verdicts) {
    finalByRun.set(v.runId, v);
    if (v.verdict === 'not_yours') everNotYours.add(v.runId);
  }
  const introduced = (runId: string): boolean | null => {
    const entry = truth.runs[runId];
    return entry ? Object.values(entry.introducedByBranch).some(Boolean) : null;
  };
  // Strict: a wrong "Not your change" counts if it was ever shown, even if a later verdict replaced it.
  const wrongNotYoursRuns = [...everNotYours]
    .map((id) => runById.get(id))
    .filter((r): r is RunRecord => r !== undefined && introduced(r.runId) === true)
    .map((r) => r.runId)
    .sort(cmp);
  let notMine = 0;
  let cleared = 0;
  for (const [id, v] of finalByRun) {
    const r = runById.get(id);
    if (!r || r.status !== 'failed' || introduced(r.runId) !== false) continue;
    notMine += 1;
    if (v.verdict === 'not_yours') cleared += 1;
  }

  const { perCause, ...grouping } = main;
  const strip = ({ perCause: _p, ...rest }: ReturnType<typeof scoreGrouping>): GroupingScore => rest;
  return {
    week: truth.week,
    metrics: {
      ...grouping,
      redBuilds: input.runs.filter((r) => r.status === 'failed').length,
      issues: created.size, banners, perTest: perTestCount(input.runs, input.failures),
      wrongNotYours: wrongNotYoursRuns.length,
      // With no run the truth clears, there is nothing to cover.
      notYoursCoverage: notMine === 0 ? 1 : cleared / notMine,
      aiCalls: input.aiCalls, aiCostUsd: input.aiCostUsd,
    },
    expected: truth.expected,
    baselines: { exactSignature: strip(exactSignature), perTest: strip(perTest) },
    perCause,
    wrongNotYoursRuns,
  };
}

/** The proof strip's view of a score (src/resolverContracts.ts EvalView). */
export function toEvalView(
  s: EvalScore, meta: { rulesHash: string; frozen: boolean; ranAt: string; onSite: boolean },
): EvalView {
  return {
    precision: s.metrics.precision, recall: s.metrics.recall, causesFound: s.metrics.causesFound,
    causesTotal: s.metrics.causesTotal, wrongNotYours: s.metrics.wrongNotYours,
    notYoursCoverage: s.metrics.notYoursCoverage, ...meta,
    perCause: s.perCause.map((row) => ({ ...row })),
  };
}
