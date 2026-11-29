import { describe, it, expect } from 'vitest';
import type { FailureRecord, RunRecord } from '../../src/contracts';
import { perTestCount } from '../../src/engine/baseline';

// ---- local fixtures ----
function mkRun(runId: string, o: Partial<RunRecord> = {}): RunRecord {
  return {
    ci: 'github', repo: 'shop-api', branch: 'main', defaultBranch: 'main', sha: 'a'.repeat(40), job: 'test',
    attempt: 1, runId, runUrl: `https://ci.example/run/${runId}`, runnerImage: null, status: 'failed',
    startedAt: '2026-11-20T10:00:00.000Z', id: `r${runId}`, idemKey: `k${runId}`, workItemKey: null,
    source: 'weekA', receivedAt: '2026-11-20T10:00:00.000Z', ...o,
  };
}

let n = 0;
function mkFail(run: RunRecord, testName: string | null): FailureRecord {
  n += 1;
  return {
    id: `f${n}`, runId: run.id, testName, errorLine: 'expected 3 to be 4', patternClass: 'assertion',
    frames: [], excerpt: '', signatureHash: 'aaaa',
  };
}

describe('perTestCount', () => {
  it('counts a test once per repo, however many runs it failed in', () => {
    const a = mkRun('1');
    const b = mkRun('2');
    expect(perTestCount([a, b], [mkFail(a, 'cart total'), mkFail(b, 'cart total'), mkFail(b, 'tax')])).toBe(2);
  });

  it('counts the same test name in two repos twice', () => {
    const a = mkRun('1', { repo: 'shop-api' });
    const b = mkRun('2', { repo: 'cart' });
    expect(perTestCount([a, b], [mkFail(a, 'cart total'), mkFail(b, 'cart total')])).toBe(2);
  });

  it('counts failures with no test name once per failing (repo, job)', () => {
    const a = mkRun('1');
    const b = mkRun('2');
    const c = mkRun('3', { job: 'lint' });
    const d = mkRun('4', { repo: 'cart' });
    expect(perTestCount([a, b, c, d], [mkFail(a, null), mkFail(b, null), mkFail(c, null), mkFail(d, null)])).toBe(3);
  });

  it('adds named tests and nameless (repo, job) pairs together', () => {
    const a = mkRun('1');
    const b = mkRun('2', { repo: 'cart' });
    // A test named like a job never collides with the job's nameless pair.
    expect(perTestCount([a, b], [mkFail(a, 'test'), mkFail(a, null), mkFail(b, 'checkout')])).toBe(3);
  });

  it('is 0 for no failures and skips a failure whose run is missing', () => {
    const a = mkRun('1');
    expect(perTestCount([a], [])).toBe(0);
    expect(perTestCount([a], [mkFail(mkRun('99'), 'gone'), mkFail(a, 'kept')])).toBe(1);
  });
});
