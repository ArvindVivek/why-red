import { describe, expect, it } from 'vitest';
import type { FailureRecord, IssueAction, RunRecord, Verdict } from '../../src/contracts';
import { score, scoreGrouping, toEvalView, type Truth } from '../../src/eval/score';
import { contractCause, contractRun, contractVerdict } from '../store/storeContract';

// Record ids differ from CI run ids on purpose: the truth file speaks run ids, the rows speak record ids.
const run = (runId: string, over: Partial<RunRecord> = {}): RunRecord =>
  contractRun(`weekA:${runId}`, { runId, idemKey: `idem:${runId}`, ...over });

function fail(runId: string, n: number, signatureHash: string, testName: string | null): FailureRecord {
  return { id: `weekA:${runId}#${n}`, runId: `weekA:${runId}`, testName, errorLine: `err ${signatureHash}`,
    patternClass: 'other', frames: [], excerpt: '', signatureHash };
}

const verdict = (runId: string, v: Verdict['verdict']): Verdict => contractVerdict(`weekA:${runId}`, 'SHOP-1',
  { verdict: v });

// Two true causes. T1 has 4 failures over 3 runs (one run fails twice); T2 has 2 failures.
// Predicted: P1 = {sigA, sigB} (3 of T1), sigC has no cause, P2 = {sigD} (all of T2).
const truth: Truth = {
  week: 'A',
  failures: { 1: 'T1', 2: 'T1', 3: 'T1', 4: 'T2', 5: 'T2' },
  runs: {
    2: { introducedByBranch: { T1: false } },
    3: { introducedByBranch: { T1: false } },
    4: { introducedByBranch: { T2: true } },
    5: { introducedByBranch: { T2: true } },
    6: { introducedByBranch: { T1: false } },
  },
  expected: { causes: 2, issues: 2, banners: 1 },
};
const runs = [run('1'), run('2'), run('3'), run('4'), run('5'), run('6', { status: 'passed' })];
const failures = [
  fail('1', 0, 'sigA', 'test_a'), fail('1', 1, 'sigB', 'test_b'), fail('2', 0, 'sigA', 'test_a'),
  fail('3', 0, 'sigC', null), fail('4', 0, 'sigD', null), fail('5', 0, 'sigD', null),
];
const causes = [contractCause('P1', { signatureHashes: ['sigA', 'sigB'] }),
  contractCause('P2', { signatureHashes: ['sigD'] })];
const actions: IssueAction[] = [
  { type: 'create', causeId: 'P1', summary: 's', description: 'd', throughEventAt: '2026-11-20T10:00:00.000Z' },
  { type: 'create', causeId: 'P1', summary: 's', description: 'd', throughEventAt: '2026-11-20T10:00:00.000Z' },
  { type: 'banner', causeId: 'P3' },
  { type: 'banner', causeId: 'P2' },
  { type: 'create', causeId: 'P2', summary: 's', description: 'd', throughEventAt: '2026-11-20T10:00:00.000Z' },
  { type: 'none', causeId: 'P4', reason: 'r' },
];
const verdicts = [
  verdict('2', 'not_yours'),
  verdict('3', 'not_yours'), verdict('3', 'possibly_yours'),
  verdict('4', 'not_yours'), verdict('4', 'possibly_yours'),
  verdict('5', 'possibly_yours'),
  verdict('6', 'passing'),
];
const result = score({ truth, runs, failures, causes, actions, verdicts, aiCalls: 3, aiCostUsd: 0.0123 });

describe('score', () => {
  it('counts pairwise precision and recall over failures', () => {
    // Same-cause pairs: P1 holds 3 (3 pairs, all T1), T2 has 1 pair in P2. True pairs: T1 4 -> 6, T2 2 -> 1.
    expect(result.metrics.precision).toBe(1);
    expect(result.metrics.recall).toBeCloseTo(4 / 7, 10);
    expect(result.metrics.groups).toBe(3);
  });

  it('finds a true cause only at 80% of its failures in one cause at 80% purity', () => {
    // T1: 3 of 4 (75%) in P1, so not found. T2: 2 of 2 at purity 1, found.
    expect(result.metrics.causesFound).toBe(1);
    expect(result.metrics.causesTotal).toBe(2);
    expect(result.perCause).toEqual([
      { trueCause: 'T1', predicted: 'P1', failures: 4, purity: 1 },
      { trueCause: 'T2', predicted: 'P2', failures: 2, purity: 1 },
    ]);
  });

  it('scores the exact-signature and one-per-test baselines', () => {
    expect(result.baselines.exactSignature).toEqual({
      precision: 1, recall: 2 / 7, causesFound: 1, causesTotal: 2, groups: 4,
    });
    // One per test: test_a (2 x T1), test_b (T1), and the build job (1 x T1, 2 x T2).
    expect(result.baselines.perTest).toEqual({
      precision: 0.5, recall: 2 / 7, causesFound: 0, causesTotal: 2, groups: 3,
    });
    expect(result.metrics.perTest).toBe(3);
  });

  it('counts distinct issues filed, and banners only for causes that never got an issue', () => {
    expect(result.metrics.issues).toBe(2);
    expect(result.metrics.banners).toBe(1);
    expect(result.metrics.redBuilds).toBe(5);
  });

  it('counts any wrong "Not your change" ever shown, and coverage from final verdicts', () => {
    expect(result.metrics.wrongNotYours).toBe(1);
    expect(result.wrongNotYoursRuns).toEqual(['4']);
    // Runs 2 and 3 are not the branch's fault; only 2 ended as "Not your change". Passed run 6 does not count.
    expect(result.metrics.notYoursCoverage).toBe(0.5);
  });

  it('passes AI calls and cost through, and the expected totals', () => {
    expect(result.metrics.aiCalls).toBe(3);
    expect(result.metrics.aiCostUsd).toBe(0.0123);
    expect(result.expected).toEqual({ causes: 2, issues: 2, banners: 1 });
  });

  it('maps to the proof strip view', () => {
    const meta = { rulesHash: '0123456789abcdef', frozen: false, ranAt: '2026-11-28T00:00:00.000Z', onSite: false };
    expect(toEvalView(result, meta)).toEqual({
      precision: 1, recall: 4 / 7, causesFound: 1, causesTotal: 2, wrongNotYours: 1, notYoursCoverage: 0.5,
      ...meta, perCause: result.perCause,
    });
  });

  it('ignores failures of runs the truth does not label', () => {
    const extra = score({
      truth, runs: [...runs, run('9')], failures: [...failures, fail('9', 0, 'sigA', 'test_a')], causes, actions,
      verdicts, aiCalls: 0, aiCostUsd: 0,
    });
    expect(extra.metrics.recall).toBe(result.metrics.recall);
    expect(extra.metrics.precision).toBe(1);
  });
});

describe('scoreGrouping', () => {
  it('gives 1 for precision and recall when there is no pair to judge', () => {
    expect(scoreGrouping([{ truth: 'T', predicted: 'P' }])).toMatchObject({ precision: 1, recall: 1, causesFound: 1 });
    expect(scoreGrouping([])).toMatchObject({ precision: 1, recall: 1, causesFound: 0, causesTotal: 0 });
  });

  it('scores a perfect grouping as 1 and 1 with every cause found', () => {
    const items = ['A', 'A', 'B', 'B', 'B'].map((t) => ({ truth: t, predicted: `p${t}` }));
    expect(scoreGrouping(items)).toMatchObject({ precision: 1, recall: 1, causesFound: 2, causesTotal: 2 });
  });

  it('scores one big group: full recall, low precision, purity below the bar', () => {
    const items = ['A', 'A', 'B', 'B'].map((t) => ({ truth: t, predicted: 'all' }));
    // 6 predicted pairs, 2 of them true.
    expect(scoreGrouping(items)).toMatchObject({ precision: 2 / 6, recall: 1, causesFound: 0 });
  });
});
