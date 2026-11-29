import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { Cause, FailureRecord, RunRecord } from '../../src/contracts';
import { kindFor } from '../../src/engine/kinds';

// ---- local fixtures ----
const T0 = Date.parse('2026-11-20T10:00:00Z');
const at = (min: number): string => new Date(T0 + min * 60_000).toISOString();
const sha = (prefix: string): string => prefix.padEnd(40, '0');

function mkRun(runId: string, o: Partial<RunRecord> = {}): RunRecord {
  return {
    ci: 'github', repo: 'shop-api', branch: 'main', defaultBranch: 'main', sha: sha('aaaaaaa'), job: 'test',
    attempt: 1, runId, runUrl: `https://ci.example/run/${runId}`, runnerImage: null, status: 'failed',
    startedAt: at(0), id: `r${runId}`, idemKey: `k${runId}`, workItemKey: null, source: 'weekA', receivedAt: at(0),
    ...o,
  };
}

function mkFail(run: RunRecord, o: Partial<FailureRecord> = {}): FailureRecord {
  return {
    id: `f${run.runId}-${o.testName ?? 'x'}`, runId: run.id, testName: null, errorLine: 'expected 3 to be 4',
    patternClass: 'assertion', frames: [], excerpt: '', signatureHash: 'aaaa', ...o,
  };
}

const cause: Cause = {
  id: 'c1', kind: 'unsure', kindEvidence: '', title: 'Checkout total is wrong', titleSource: 'rules', state: 'open',
  jiraKey: null, firstSeenAt: at(0), updatedAt: at(0), firstBadSha: null, fixedSha: null, signatureHashes: ['aaaa'],
  joins: [], failureCount: 0, repoCount: 0, dayCount: 0, lastCommentEventAt: null, version: 1, simulated: false,
};

const kind = (runs: RunRecord[], failures: FailureRecord[]) => kindFor(cause, runs, failures);

// main: pass at prev, then fail at X, fail again
function regressionRuns(): { runs: RunRecord[]; failures: FailureRecord[] } {
  const prev = mkRun('300', { status: 'passed', sha: sha('1111111'), startedAt: at(0) });
  const x = mkRun('301', { sha: sha('9f3e1c2'), startedAt: at(10) });
  const next = mkRun('302', { sha: sha('2222222'), startedAt: at(20) });
  return { runs: [prev, x, next], failures: [mkFail(x), mkFail(next)] };
}

describe('kindFor: outside_outage', () => {
  it('fires when network is the dominant class and counts distinct repos', () => {
    const a = mkRun('1', { repo: 'shop-api', startedAt: at(0) });
    const b = mkRun('2', { repo: 'cart', startedAt: at(5) });
    const fs = [a, b].map((r) => mkFail(r, { patternClass: 'network', errorLine: 'npm ERR! network ETIMEDOUT' }));
    expect(kind([a, b], fs)).toEqual({
      kind: 'outside_outage', evidence: '`npm ERR! network ETIMEDOUT` (network or registry error), 2 repos',
      firstBadSha: null, fixedSha: null,
    });
  });

  it('fires for rate_limit and says "1 repo" for one repo', () => {
    const a = mkRun('1');
    const r = kind([a], [mkFail(a, { patternClass: 'rate_limit', errorLine: 'HTTP 429 Too Many Requests' })]);
    expect(r.kind).toBe('outside_outage');
    expect(r.evidence).toBe('`HTTP 429 Too Many Requests` (network or registry error), 1 repo');
  });

  it('beats missing_tool when the classes say network', () => {
    const runs = ['1', '2', '3'].map((id, i) => mkRun(id, { startedAt: at(i) }));
    const fs = [
      mkFail(runs[0], { patternClass: 'network' }), mkFail(runs[1], { patternClass: 'network' }),
      mkFail(runs[2], { patternClass: 'missing_tool' }),
    ];
    expect(kind(runs, fs).kind).toBe('outside_outage');
  });

  it('breaks a class tie by the PatternClass union order (network before missing_tool)', () => {
    const a = mkRun('1');
    const b = mkRun('2', { startedAt: at(1) });
    const fs = [mkFail(a, { patternClass: 'missing_tool' }), mkFail(b, { patternClass: 'network' })];
    expect(kind([a, b], fs).kind).toBe('outside_outage');
  });
});

describe('kindFor: environment_change', () => {
  it('fires for a dominant missing_tool class', () => {
    const a = mkRun('1');
    const r = kind([a], [mkFail(a, { patternClass: 'missing_tool', errorLine: 'jq: command not found' })]);
    expect(r).toEqual({
      kind: 'environment_change', evidence: '`jq: command not found` (a tool is missing on the build machine)',
      firstBadSha: null, fixedSha: null,
    });
  });

  it('fires when the runner image differs between the last pass and the first fail of the job', () => {
    const pass = mkRun('10', { status: 'passed', runnerImage: 'ubuntu-22.04', startedAt: at(0) });
    const fail = mkRun('11', { runnerImage: 'ubuntu-24.04', startedAt: at(5), branch: 'SHOP-1-x' });
    const r = kind([pass, fail], [mkFail(fail)]);
    expect(r.kind).toBe('environment_change');
    expect(r.evidence).toBe('`expected 3 to be 4`; runner changed from ubuntu-22.04 to ubuntu-24.04');
  });

  it('prefers the image-change evidence over the missing-tool evidence', () => {
    const pass = mkRun('10', { status: 'passed', runnerImage: 'img-a', startedAt: at(0) });
    const fail = mkRun('11', { runnerImage: 'img-b', startedAt: at(5) });
    const r = kind([pass, fail], [mkFail(fail, { patternClass: 'missing_tool', errorLine: 'make: not found' })]);
    expect(r.evidence).toBe('`make: not found`; runner changed from img-a to img-b');
  });

  it('ignores an image change when either image is unknown', () => {
    const pass = mkRun('10', { status: 'passed', runnerImage: null, startedAt: at(0), sha: sha('bbbbbbb') });
    const fail = mkRun('11', { runnerImage: 'ubuntu-24.04', startedAt: at(5), branch: 'SHOP-1-x' });
    expect(kind([pass, fail], [mkFail(fail)]).kind).toBe('unsure');
  });

  it('only compares with a pass of the same repo and job, before the first fail', () => {
    const otherJob = mkRun('10', { status: 'passed', runnerImage: 'img-a', job: 'lint', startedAt: at(0) });
    const fail = mkRun('11', { runnerImage: 'img-b', startedAt: at(5), branch: 'SHOP-1-x' });
    const laterPass = mkRun('12', { status: 'passed', runnerImage: 'img-a', startedAt: at(9), sha: sha('ccccccc') });
    expect(kind([otherJob, fail, laterPass], [mkFail(fail)]).kind).toBe('unsure');
  });
});

describe('kindFor: recurring_flaky', () => {
  it('fires when one (repo, sha, job) both passed and failed', () => {
    const f = mkRun('102', { sha: sha('abc1234'), startedAt: at(0), branch: 'SHOP-9' });
    const p = mkRun('103', { sha: sha('abc1234'), startedAt: at(4), status: 'passed', branch: 'SHOP-9' });
    expect(kind([f, p], [mkFail(f)])).toEqual({
      kind: 'recurring_flaky', evidence: 'Commit abc1234 both passed (run 103) and failed (run 102)',
      firstBadSha: null, fixedSha: null,
    });
  });

  it('uses the earliest failed run and the earliest passed run of that commit', () => {
    const f1 = mkRun('201', { sha: sha('abc1234'), startedAt: at(0), branch: 'b' });
    const f2 = mkRun('202', { sha: sha('abc1234'), startedAt: at(3), branch: 'b' });
    const p1 = mkRun('203', { sha: sha('abc1234'), startedAt: at(6), status: 'passed', branch: 'b' });
    const p2 = mkRun('204', { sha: sha('abc1234'), startedAt: at(9), status: 'passed', branch: 'b' });
    expect(kind([p2, f2, p1, f1], [mkFail(f2), mkFail(f1)]).evidence)
      .toBe('Commit abc1234 both passed (run 203) and failed (run 201)');
  });

  it('does not fire when the passing run is in another job', () => {
    const f = mkRun('1', { sha: sha('abc1234'), branch: 'b' });
    const p = mkRun('2', { sha: sha('abc1234'), status: 'passed', job: 'lint', branch: 'b', startedAt: at(1) });
    expect(kind([f, p], [mkFail(f)]).kind).toBe('unsure');
  });
});

describe('kindFor: code_regression', () => {
  it('fires after main passed and then failed twice from commit X', () => {
    const { runs, failures } = regressionRuns();
    expect(kind(runs, failures)).toEqual({
      kind: 'code_regression', evidence: 'Started on main at commit 9f3e1c2; main passed at 1111111 just before',
      firstBadSha: sha('9f3e1c2'), fixedSha: null,
    });
  });

  it('does not fire on a single failing main run', () => {
    const { runs, failures } = regressionRuns();
    expect(kind(runs.slice(0, 2), failures.slice(0, 1)).kind).toBe('unsure');
  });

  it('does not fire when the main run before X failed', () => {
    const { runs, failures } = regressionRuns();
    runs[0] = { ...runs[0], status: 'failed' };
    expect(kind(runs, failures).kind).toBe('unsure');
  });

  it('does not fire when a main run in the streak failed without this cause', () => {
    const { runs, failures } = regressionRuns();
    const other = mkRun('305', { sha: sha('3333333'), startedAt: at(15) });
    expect(kind([...runs, other], failures).kind).toBe('unsure');
  });

  it('records fixedSha from the first later passing main run', () => {
    const { runs, failures } = regressionRuns();
    const fix = mkRun('303', { status: 'passed', sha: sha('7a7a7a7'), startedAt: at(30) });
    const fix2 = mkRun('304', { status: 'passed', sha: sha('8b8b8b8'), startedAt: at(40) });
    const r = kind([...runs, fix2, fix], failures);
    expect(r.kind).toBe('code_regression');
    expect(r.firstBadSha).toBe(sha('9f3e1c2'));
    expect(r.fixedSha).toBe(sha('7a7a7a7'));
  });

  it('ignores runs on other branches when walking main', () => {
    const { runs, failures } = regressionRuns();
    const pr = mkRun('310', { status: 'passed', branch: 'SHOP-5-fix', sha: sha('4444444'), startedAt: at(15) });
    expect(kind([...runs, pr], failures).kind).toBe('code_regression');
  });
});

describe('kindFor: unsure and shared rules', () => {
  it('returns the unsure evidence when nothing matches', () => {
    const a = mkRun('1', { branch: 'SHOP-2' });
    expect(kind([a], [mkFail(a)])).toEqual({
      kind: 'unsure', evidence: 'No rule matched yet', firstBadSha: null, fixedSha: null,
    });
  });

  it('takes the error line from the earliest failure, whatever the input order', () => {
    const late = mkRun('2', { startedAt: at(9), repo: 'cart' });
    const early = mkRun('1', { startedAt: at(1) });
    const fs = [
      mkFail(late, { patternClass: 'network', errorLine: 'late line' }),
      mkFail(early, { patternClass: 'network', errorLine: 'early line' }),
    ];
    expect(kind([late, early], fs).evidence).toBe('`early line` (network or registry error), 2 repos');
  });

  it('gives the same kind for any order of runs and failures', () => {
    const { runs, failures } = regressionRuns();
    const fix = mkRun('303', { status: 'passed', sha: sha('7a7a7a7'), startedAt: at(30) });
    const pr = mkRun('320', { branch: 'SHOP-7', sha: sha('5555555'), startedAt: at(12) });
    const allRuns = [...runs, fix, pr];
    const allFails = [...failures, mkFail(pr), mkFail(runs[1], { id: 'extra', testName: 't2' })];
    const expected = kind(allRuns, allFails);
    fc.assert(fc.property(
      fc.shuffledSubarray(allRuns, { minLength: allRuns.length }),
      fc.shuffledSubarray(allFails, { minLength: allFails.length }),
      (rs, fs) => { expect(kind(rs, fs)).toEqual(expected); },
    ));
    expect(expected.kind).toBe('code_regression');
  });
});
