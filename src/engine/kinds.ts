// Kind rules (design 4.4). The first rule that fires wins and records a fixed-template evidence string, so the
// panel, Rovo and Jira all say the same words. Pure: event time only, and every pick is sorted with explicit
// tie-breaks (startedAt, then runId, then id) so input order never changes the answer.
import type { Cause, CauseKind, FailureRecord, PatternClass, RunRecord } from '../contracts';
import { REGRESSION_ISSUE_AT_MAIN_FAILURE } from './constants';

// Same order as the PatternClass union in contracts.ts; it breaks ties for the dominant class.
const CLASS_ORDER: readonly PatternClass[] = [
  'network', 'rate_limit', 'missing_tool', 'assertion', 'exception', 'timeout',
  'lock', 'oom', 'compile', 'port', 'dependency', 'other',
];

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareRunsByEventTime(a: RunRecord, b: RunRecord): number {
  return Date.parse(a.startedAt) - Date.parse(b.startedAt) || cmpStr(a.runId, b.runId) || cmpStr(a.id, b.id);
}

export function sortRunsByEventTime(runs: readonly RunRecord[]): RunRecord[] {
  return [...runs].sort(compareRunsByEventTime);
}

export function sha7(sha: string): string {
  return sha.slice(0, 7);
}

/** UTC calendar day ("YYYY-MM-DD") of an event time. */
export function utcDayOf(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

/** Distinct failed runs that carry this cause, in event order: 14 failing tests in one run count once. */
export function failingRunsOfCause(runs: readonly RunRecord[], failures: readonly FailureRecord[]): RunRecord[] {
  const ids = new Set(failures.map((f) => f.runId));
  return sortRunsByEventTime(runs.filter((r) => r.status === 'failed' && ids.has(r.id)));
}

/** The error line of the cause's earliest failure (by its run's startedAt, then runId, then failure id). */
export function causeErrorLine(runs: readonly RunRecord[], failures: readonly FailureRecord[]): string {
  const byId = new Map(runs.map((r) => [r.id, r]));
  let best: { f: FailureRecord; run: RunRecord | undefined } | null = null;
  for (const f of failures) {
    const run = byId.get(f.runId);
    if (best === null || earlierFailure(f, run, best.f, best.run)) best = { f, run };
  }
  return best?.f.errorLine ?? '';
}

function earlierFailure(
  a: FailureRecord, ra: RunRecord | undefined, b: FailureRecord, rb: RunRecord | undefined,
): boolean {
  // A failure whose run is missing sorts last: it has no event time to place it.
  if (ra && !rb) return true;
  if (!ra && rb) return false;
  const byRun = ra && rb ? compareRunsByEventTime(ra, rb) : 0;
  return byRun < 0 || (byRun === 0 && cmpStr(a.id, b.id) < 0);
}

function dominantClass(failures: readonly FailureRecord[]): PatternClass | null {
  const counts = new Map<PatternClass, number>();
  for (const f of failures) counts.set(f.patternClass, (counts.get(f.patternClass) ?? 0) + 1);
  let best: PatternClass | null = null;
  for (const c of CLASS_ORDER) {
    const n = counts.get(c) ?? 0;
    if (n > 0 && (best === null || n > (counts.get(best) ?? 0))) best = c;
  }
  return best;
}

function groupBy<T>(items: readonly T[], key: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const t of items) {
    const k = key(t);
    const list = out.get(k);
    if (list) list.push(t);
    else out.set(k, [t]);
  }
  return out;
}

const repoJob = (r: RunRecord): string => `${r.repo}\u0000${r.job}`;

function runnerImageChange(
  runs: readonly RunRecord[], failing: readonly RunRecord[],
): { imgA: string; imgB: string } | null {
  const passedByJob = groupBy(sortRunsByEventTime(runs.filter((r) => r.status === 'passed')), repoJob);
  const failingByJob = groupBy(failing, repoJob);
  for (const key of [...failingByJob.keys()].sort(cmpStr)) {
    const first = (failingByJob.get(key) ?? [])[0];
    const before = (passedByJob.get(key) ?? []).filter((p) => compareRunsByEventTime(p, first) < 0);
    const lastPass = before[before.length - 1];
    const imgA = lastPass?.runnerImage ?? null;
    const imgB = first.runnerImage ?? null;
    if (imgA !== null && imgB !== null && imgA !== imgB) return { imgA, imgB };
  }
  return null;
}

function sameCommitPassAndFail(
  runs: readonly RunRecord[], failing: readonly RunRecord[],
): { p: RunRecord; f: RunRecord } | null {
  const passed = sortRunsByEventTime(runs.filter((r) => r.status === 'passed'));
  // failing is in event order, so the first hit is the earliest failed run of any qualifying (repo, sha, job).
  for (const f of failing) {
    const p = passed.find((r) => r.repo === f.repo && r.sha === f.sha && r.job === f.job);
    if (p) return { p, f };
  }
  return null;
}

export interface MainRegression {
  repo: string; job: string;
  firstBad: RunRecord;      // the cause's first failing default-branch run: commit X
  lastPass: RunRecord;      // the default-branch run of that job just before X, which passed
  failing: RunRecord[];     // every default-branch run of that job from X up to the first later pass
  fix: RunRecord | null;    // the first later passing default-branch run of that job
}

/** Design 4.4 rule 4: main passed, then from commit X every main run of the job failed with this cause. */
export function mainRegressionOf(
  runs: readonly RunRecord[], failures: readonly FailureRecord[],
): MainRegression | null {
  const failingIds = new Set(failingRunsOfCause(runs, failures).map((r) => r.id));
  const mainRuns = groupBy(sortRunsByEventTime(runs.filter((r) => r.branch === r.defaultBranch)), repoJob);
  let best: MainRegression | null = null;
  for (const key of [...mainRuns.keys()].sort(cmpStr)) {
    const list = mainRuns.get(key) ?? [];
    const i = list.findIndex((r) => failingIds.has(r.id));
    if (i < 1 || list[i - 1].status !== 'passed') continue;
    const streak: RunRecord[] = [];
    let j = i;
    let broken = false;
    for (; j < list.length && list[j].status !== 'passed'; j += 1) {
      if (!failingIds.has(list[j].id)) { broken = true; break; }
      streak.push(list[j]);
    }
    if (broken || streak.length < REGRESSION_ISSUE_AT_MAIN_FAILURE) continue;
    const found: MainRegression = {
      repo: list[i].repo, job: list[i].job, firstBad: list[i], lastPass: list[i - 1], failing: streak,
      fix: list[j] ?? null,
    };
    if (best === null || compareRunsByEventTime(found.firstBad, best.firstBad) < 0) best = found;
  }
  return best;
}

export function pluralize(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function kindFor(
  cause: Cause, runs: RunRecord[], failures: FailureRecord[],
): { kind: CauseKind; evidence: string; firstBadSha: string | null; fixedSha: string | null } {
  void cause; // the kind is derived from stored rows only; the cause's previous kind never biases it
  const failing = failingRunsOfCause(runs, failures);
  const errorLine = causeErrorLine(runs, failures);
  const cls = dominantClass(failures);
  const none = { firstBadSha: null, fixedSha: null };

  if (cls === 'network' || cls === 'rate_limit') {
    const repos = new Set(failing.map((r) => r.repo)).size;
    const evidence = `\`${errorLine}\` (network or registry error), ${pluralize(repos, 'repo')}`;
    return { kind: 'outside_outage', evidence, ...none };
  }

  const image = runnerImageChange(runs, failing);
  if (image) {
    const evidence = `\`${errorLine}\`; runner changed from ${image.imgA} to ${image.imgB}`;
    return { kind: 'environment_change', evidence, ...none };
  }
  if (cls === 'missing_tool') {
    const evidence = `\`${errorLine}\` (a tool is missing on the build machine)`;
    return { kind: 'environment_change', evidence, ...none };
  }

  const flake = sameCommitPassAndFail(runs, failing);
  if (flake) {
    return {
      kind: 'recurring_flaky',
      evidence: `Commit ${sha7(flake.f.sha)} both passed (run ${flake.p.runId}) and failed (run ${flake.f.runId})`,
      ...none,
    };
  }

  const reg = mainRegressionOf(runs, failures);
  if (reg) {
    return {
      kind: 'code_regression',
      evidence: `Started on main at commit ${sha7(reg.firstBad.sha)}; `
        + `main passed at ${sha7(reg.lastPass.sha)} just before`,
      firstBadSha: reg.firstBad.sha,
      fixedSha: reg.fix?.sha ?? null,
    };
  }

  return { kind: 'unsure', evidence: 'No rule matched yet', ...none };
}
