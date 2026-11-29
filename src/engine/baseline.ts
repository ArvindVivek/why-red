// Per-test baseline (design 4.6): how many issues a one-issue-per-test tool (Flakinator, Trunk ticketing,
// FlakeLens) would file for the same failures, so the eval can compare it with one issue per cause.
import type { FailureRecord, RunRecord } from '../contracts';

export function perTestCount(runs: RunRecord[], failures: FailureRecord[]): number {
  const byId = new Map(runs.map((r) => [r.id, r]));
  const keys = new Set<string>();
  for (const f of failures) {
    const run = byId.get(f.runId);
    if (!run) continue; // a failure without its run has no repo, so no tool could file it either
    // A failure with no test name is filed per failing (repo, job), the closest thing such a tool has to a test.
    keys.add(f.testName === null ? `job\u0000${run.repo}\u0000${run.job}` : `test\u0000${run.repo}\u0000${f.testName}`);
  }
  return keys.size;
}
