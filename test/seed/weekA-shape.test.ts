// Pins the shape of the Week A seed and every scenario fact S1-S9 (build-plan section 7).
// These checks read only the seed files and the timeline, never the engine.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { IngestPayload } from '../../src/contracts';
import { buildSeed, runUrl, type Truth } from '../../demo/build-seed';
import { SCENARIOS } from '../../demo/scenarios';
import {
  at, dayOf, IMAGE_NEW, IMAGE_OLD, IMAGE_SWITCH_AT, REPO_SOURCE, SHA_FIX, SHA_REGRESSION, weekATimeline, WORK_ITEMS,
  type RepoName, type WorkItem,
} from '../../demo/schedule';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = <T>(rel: string): T => JSON.parse(readFileSync(path.join(ROOT, rel), 'utf8')) as T;

const payloads = readJson<IngestPayload[]>('seed/weekA/payloads.json');
const oneMore = readJson<IngestPayload>('seed/weekA/oneMore.json');
const truth = readJson<Truth>('seed/weekA.truth.json');
const timeline = weekATimeline();

const ALLOWED_KEYS = new Set([
  'ci', 'repo', 'branch', 'defaultBranch', 'sha', 'branchShas', 'prNumber', 'prTarget', 'prState', 'prOpenedAt',
  'job', 'attempt', 'runId', 'runUrl', 'runnerImage', 'status', 'startedAt', 'logTail', 'junitXml', 'simulated',
]);
const MAIN = 'main';
const byId = new Map(payloads.map((p) => [p.runId, p]));
const run = (id: string): IngestPayload => {
  const p = byId.get(id);
  if (!p) throw new Error(`no run ${id}`);
  return p;
};
const causeOf = (p: IngestPayload): string | undefined => truth.failures[p.runId];
const ofCause = (cause: string): IngestPayload[] => payloads.filter((p) => causeOf(p) === cause);
const onItem = (item: WorkItem): IngestPayload[] =>
  payloads.filter((p) => p.repo === WORK_ITEMS[item].repo && p.branch === WORK_ITEMS[item].branch);
const days = (ps: IngestPayload[]): number[] => [...new Set(ps.map((p) => dayOf(p.startedAt)))].sort();
const mainBilling = payloads.filter((p) => p.repo === 'billing' && p.branch === MAIN && p.job === 'test');
const scenario = (id: string) => {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`no scenario ${id}`);
  return s;
};

describe('Week A seed shape', () => {
  it('is up to date with the timeline and the captured logs', () => {
    const built = buildSeed('A', timeline);
    expect(built.payloads).toEqual(payloads);
    expect(built.oneMore).toEqual(oneMore);
    expect(built.truth).toEqual(truth);
  });

  it('sends only IngestPayload fields with the right types', () => {
    for (const p of [...payloads, oneMore]) {
      for (const key of Object.keys(p)) expect(ALLOWED_KEYS, `${p.runId}.${key}`).toContain(key);
      expect(p.ci).toBe('github');
      expect(p.defaultBranch).toBe(MAIN);
      expect(p.sha).toMatch(/^[0-9a-f]{40}$/);
      for (const sha of p.branchShas ?? []) expect(sha).toMatch(/^[0-9a-f]{40}$/);
      expect(p.attempt).toBe(1);
      expect(p.runUrl).toBe(runUrl(p.repo, p.runId));
      expect(p.startedAt).toMatch(/^2026-11-(16|17|18|19|20)T\d{2}:\d{2}:00Z$/);
      expect(Object.keys(REPO_SOURCE)).toContain(p.repo);
      if (p.branch === MAIN) {
        expect(p.branchShas).toEqual([]);
        expect(p.prNumber).toBeNull();
      } else {
        expect(p.branch).toMatch(/^feature\/SHOP-\d{3}-[a-z-]+$/);
        expect(p.branchShas?.[0]).toBe(p.sha);
      }
      if (p.prNumber !== null) {
        expect(p.prState).toBe('open');
        expect(p.prTarget).toBe(MAIN);
        expect(p.prOpenedAt).toMatch(/^2026-11-\d{2}T\d{2}:\d{2}:00Z$/);
        expect(p.prOpenedAt! <= p.startedAt).toBe(true);
      }
      expect(p.junitXml).toBeUndefined();
      if (p.status === 'passed') expect(p.logTail).toBeUndefined();
      else {
        expect(p.logTail?.length).toBeGreaterThan(0);
        expect(Buffer.byteLength(p.logTail ?? '')).toBeLessThanOrEqual(64 * 1024);
      }
    }
  });

  it('uses unique run ids in 4400-4650, sorted by (startedAt, runId), rising with time in each repo', () => {
    const all = [...payloads, oneMore];
    const ids = all.map((p) => Number(p.runId));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toBeGreaterThanOrEqual(4400);
      expect(id).toBeLessThanOrEqual(4650);
    }
    const sorted = [...payloads].sort((a, b) => a.startedAt.localeCompare(b.startedAt) || Number(a.runId) - Number(b.runId));
    expect(payloads.map((p) => p.runId)).toEqual(sorted.map((p) => p.runId));
    for (const repo of Object.keys(REPO_SOURCE)) {
      const mine = all.filter((p) => p.repo === repo).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
      for (let i = 1; i < mine.length; i += 1) expect(Number(mine[i].runId)).toBeGreaterThan(Number(mine[i - 1].runId));
    }
  });

  it('has a true cause for every failed run and only for those', () => {
    const failed = [...payloads, oneMore].filter((p) => p.status === 'failed');
    expect(Object.keys(truth.failures).sort()).toEqual(failed.map((p) => p.runId).sort());
    const branchFailed = failed.filter((p) => p.branch !== MAIN);
    expect(Object.keys(truth.runs).sort()).toEqual(branchFailed.map((p) => p.runId).sort());
    for (const p of branchFailed) {
      expect(Object.keys(truth.runs[p.runId].introducedByBranch)).toEqual([truth.failures[p.runId]]);
    }
    expect(truth.week).toBe('A');
    expect(truth.expected).toEqual({ causes: 6, issues: 5, banners: 1 });
  });

  it('has the staged number of failures per cause', () => {
    const counts: Record<string, number> = {};
    for (const cause of Object.values(truth.failures)) counts[cause] = (counts[cause] ?? 0) + 1;
    expect(counts).toEqual({
      'tsc-missing': 42, 'npm-timeout': 28, 'docker-429': 12, 'fixture-race': 36, timing: 8, 'billing-regression': 10,
    });
    expect(payloads.filter((p) => p.status === 'passed').length).toBe(108);
  });

  it('pairs each failure with a log that shows its cause', () => {
    const marker: Record<string, RegExp> = {
      'tsc-missing': /tsc: command not found/, 'npm-timeout': /network timeout at/, 'docker-429': /toomanyrequests/,
      'fixture-race': /database is locked|SQLITE_BUSY/, timing: /deadline exceeded/, 'billing-regression': /AssertionError/,
    };
    for (const p of [...payloads, oneMore].filter((x) => x.status === 'failed')) {
      expect(p.logTail, p.runId).toMatch(marker[truth.failures[p.runId]]);
    }
  });
});

describe('Week A scenarios', () => {
  it('S1: the new runner image breaks the build on main before the coupon PR opens', () => {
    for (const p of payloads.filter((x) => REPO_SOURCE[x.repo as RepoName] === 'ts-shop')) {
      expect(p.runnerImage).toBe(p.startedAt >= IMAGE_SWITCH_AT ? IMAGE_NEW : IMAGE_OLD);
    }
    expect(IMAGE_SWITCH_AT).toBe(at(3, '09:30'));
    const first = run('4412');
    expect([first.repo, first.branch, first.job, first.startedAt, causeOf(first)])
      .toEqual(['shop-web', MAIN, 'build', at(3, '09:58'), 'tsc-missing']);
    const tsc = ofCause('tsc-missing');
    expect(tsc[0].runId).toBe('4412');
    const pr = run('4419');
    expect([pr.repo, pr.branch, pr.job, pr.startedAt, causeOf(pr), pr.prOpenedAt])
      .toEqual(['shop-web', WORK_ITEMS['SHOP-142'].branch, 'build', at(3, '10:12'), 'tsc-missing', at(3, '10:05')]);
    expect(pr.prNumber).toBe(218);
    expect(tsc[1].runId).toBe('4419');
    expect(tsc[2].startedAt > pr.startedAt).toBe(true);
    expect(scenario('S1').issues?.[0].createdAtRunId).toBe(tsc[2].runId);
    expect(run('4411').job).toBe('test');
    expect(run('4418').sha).toBe(pr.sha);
  });

  it('S2: the tax-rounding branch breaks a test with its own change', () => {
    expect(SHA_REGRESSION.startsWith('9f3e1c2')).toBe(true);
    const own = onItem('SHOP-150');
    expect(own).toHaveLength(1);
    const [p] = own;
    expect([p.sha, p.startedAt, p.status, causeOf(p)]).toEqual([SHA_REGRESSION, at(3, '11:40'), 'failed', 'billing-regression']);
    expect(p.branchShas).toEqual([SHA_REGRESSION]);
    expect(p.logTail).toMatch(/AssertionError: assert Decimal\('0\.12'\) == Decimal\('0\.13'\)/);
    expect(truth.runs[p.runId].introducedByBranch).toEqual({ 'billing-regression': true });
    const others = Object.entries(truth.runs).filter(([id]) => id !== p.runId);
    for (const [, r] of others) expect(Object.values(r.introducedByBranch)).toEqual([false]);
    expect(ofCause('billing-regression')[0].runId).toBe(p.runId);
    expect(scenario('S2').verdicts?.[0]).toEqual({ runId: p.runId, verdict: 'possibly_yours' });
  });

  it('S3: the change lands on main, main keeps failing, and a rebased branch fails the same way', () => {
    const landed = mainBilling.find((p) => p.sha === SHA_REGRESSION);
    expect(landed?.startedAt).toBe(at(4, '09:00'));
    expect(landed?.status).toBe('failed');
    const i = mainBilling.indexOf(landed!);
    const before = mainBilling[i - 1];
    expect(before.status).toBe('passed');
    const regressionCommit = timeline.runs.find((r) => r.sha === SHA_REGRESSION && r.branch === MAIN);
    expect(regressionCommit?.parentSha).toBe(before.sha);
    const fixedAt = mainBilling.findIndex((p) => p.sha === SHA_FIX);
    const broken = mainBilling.slice(i, fixedAt);
    expect(broken.length).toBeGreaterThanOrEqual(2);
    for (const p of broken) expect(causeOf(p)).toBe('billing-regression');
    expect(scenario('S3').issues?.[0]).toEqual({ trueCauseId: 'billing-regression', createdAtRunId: broken[1].runId, summaryIncludes: '9f3e1c2' });

    const runs155 = onItem('SHOP-155');
    const firstSha = runs155[0].sha;
    expect(runs155[0].status).toBe('passed');
    const rebased = runs155.filter((p) => p.startedAt > landed!.startedAt);
    expect(rebased.length).toBeGreaterThanOrEqual(1);
    for (const p of rebased) {
      expect(p.status).toBe('failed');
      expect(causeOf(p)).toBe('billing-regression');
      expect(p.branchShas).not.toContain(firstSha);
      expect(p.branchShas).not.toContain(SHA_REGRESSION);
    }
    const last = rebased.at(-1)!;
    expect(scenario('S3').verdicts?.[0]).toEqual({ runId: last.runId, verdict: 'not_yours', evidenceType: 'main_before_run' });
    expect(mainBilling.some((p) => p.status === 'failed' && p.startedAt <= last.startedAt)).toBe(true);
    expect(mainBilling.some((p) => p.status === 'failed' && p.startedAt < (last.prOpenedAt ?? ''))).toBe(false);
  });

  it('S4: the fix lands at 10:00 on day 5 and a branch on the old base still fails', () => {
    expect(SHA_FIX.startsWith('c4d5e6f')).toBe(true);
    const fixIndex = mainBilling.findIndex((p) => p.sha === SHA_FIX);
    expect(mainBilling[fixIndex].startedAt).toBe(at(5, '10:00'));
    for (const p of mainBilling.slice(fixIndex)) expect(p.status).toBe('passed');
    const runs157 = onItem('SHOP-157');
    const late = runs157.filter((p) => p.startedAt > at(5, '10:00'));
    expect(late).toHaveLength(1);
    const [p] = late;
    expect(p.status).toBe('failed');
    expect(causeOf(p)).toBe('billing-regression');
    expect(p.branchShas).toEqual([p.sha, ...(runs157[runs157.length - 2].branchShas ?? [])]);
    expect(p.branchShas).not.toContain(SHA_FIX);
    expect(mainBilling.some((m) => m.status === 'failed' && m.startedAt < (p.prOpenedAt ?? ''))).toBe(true);
    expect(scenario('S4').verdicts?.[0]).toEqual({
      runId: p.runId, verdict: 'not_yours', evidenceType: 'main_before_pr', nextStepIncludes: 'Fixed on main at commit c4d5e6f',
    });
  });

  it('S5: the package mirror times out on days 1, 2 and 4 only', () => {
    const npm = ofCause('npm-timeout');
    expect(days(npm)).toEqual([1, 2, 4]);
    expect(scenario('S5').banners).toEqual([{ trueCauseId: 'npm-timeout', days: [1, 2, 4] }]);
    expect(scenario('S5').issues?.[0].createdAtRunId).toBe(npm.find((p) => dayOf(p.startedAt) === 4)?.runId);
  });

  it('S6: Docker Hub (simulated) refuses pulls on day 2 only, and only those runs are marked simulated', () => {
    const docker = ofCause('docker-429');
    expect(days(docker)).toEqual([2]);
    expect(payloads.filter((p) => p.simulated).map((p) => p.runId)).toEqual(docker.map((p) => p.runId));
    expect(oneMore.simulated).toBeUndefined();
    expect(scenario('S6').noIssue).toEqual(['docker-429']);
  });

  it('S7: the fixture race hits shop-api and cart every day, with a same-commit pass and fail by day 2', () => {
    const race = ofCause('fixture-race');
    expect([...new Set(race.map((p) => p.repo))].sort()).toEqual(['cart', 'shop-api']);
    expect(days(race)).toEqual([1, 2, 3, 4, 5]);
    const early = payloads.filter((p) => dayOf(p.startedAt) <= 2 && ['cart', 'shop-api'].includes(p.repo) && p.job === 'test');
    const pair = early.some((f) => causeOf(f) === 'fixture-race'
      && early.some((q) => q.status === 'passed' && q.repo === f.repo && q.sha === f.sha));
    expect(pair).toBe(true);
    expect(scenario('S7').issues?.[0].createdAtRunId).toBe(race.find((p) => dayOf(p.startedAt) === 2)?.runId);
  });

  it('S8: the timing test fails on days 2 and 4 only, with a same-commit pass and fail', () => {
    const timing = ofCause('timing');
    expect(days(timing)).toEqual([2, 4]);
    const pair = timing.some((f) => dayOf(f.startedAt) === 2
      && payloads.some((q) => q.status === 'passed' && q.repo === f.repo && q.sha === f.sha && q.job === f.job));
    expect(pair).toBe(true);
    expect(scenario('S8').issues?.[0].createdAtRunId).toBe(timing.find((p) => dayOf(p.startedAt) === 4)?.runId);
  });

  it('S9: "one more" is a lone tsc failure at day 5 10:40 on the gift-cards branch', () => {
    expect([oneMore.repo, oneMore.branch, oneMore.job, oneMore.startedAt, oneMore.status, truth.failures[oneMore.runId]])
      .toEqual(['cart', WORK_ITEMS['SHOP-160'].branch, 'build', at(5, '10:40'), 'failed', 'tsc-missing']);
    expect(byId.has(oneMore.runId)).toBe(false);
    const quiet = ofCause('tsc-missing').filter((p) => p.startedAt > at(5, '10:10') && p.startedAt < at(5, '10:40'));
    expect(quiet).toEqual([]);
    const sibling = onItem('SHOP-160').at(-1)!;
    expect([sibling.sha, sibling.job, sibling.startedAt]).toEqual([oneMore.sha, 'test', at(5, '10:39')]);
    expect(scenario('S9').comments).toEqual([{ trueCauseId: 'tsc-missing', atRunId: oneMore.runId }]);
  });

  it('every scenario verdict points at a failed run on a work branch', () => {
    for (const v of SCENARIOS.flatMap((s) => s.verdicts ?? [])) {
      const p = run(v.runId);
      expect(p.status).toBe('failed');
      expect(p.branch).not.toBe(MAIN);
    }
  });
});
