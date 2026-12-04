// Issue rules (design 4.4): two outcomes only, create or comment, plus the outage banner. Pure on stored rows:
// a threshold is "met" when the count is at or past it, so a replay in any order gives the same answer, and
// the pipeline guards against a double create.
import type { Cause, CauseKind, FailureRecord, IssueAction, RunRecord } from '../contracts';
import { BRAND } from '../brand';
import {
  BANNER_WINDOW_HOURS, COMMENT_WINDOW_MIN, ENV_ISSUE_AT_FAILURE, FLAKY_ISSUE_DAYS, MAX_EXAMPLE_RUNS,
  OUTAGE_ISSUE_DAYS, REGRESSION_ISSUE_AT_MAIN_FAILURE,
} from './constants';
import {
  causeErrorLine, failingRunsOfCause, mainRegressionOf, pluralize, sha7, sortRunsByEventTime, utcDayOf,
} from './kinds';

type CommentAction = Extract<IssueAction, { type: 'comment' }>;

const MINUTE_MS = 60_000;

// Design 1.4: every kind has a plain name and a one-line meaning shown at first contact.
const KIND_COPY: Record<CauseKind, { name: string; meaning: string }> = {
  code_regression: { name: 'Broke on main', meaning: 'A commit on main started this, and every run since fails.' },
  environment_change: {
    name: 'Build machine changed', meaning: 'Something on the build machine changed, like a missing tool.',
  },
  recurring_flaky: { name: 'Fails at random', meaning: 'The same commit both passed and failed.' },
  outside_outage: { name: 'Outside service down', meaning: 'A registry or network outside your code failed.' },
  unsure: { name: 'Not sorted yet', meaning: 'No rule matched yet.' },
};

function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** "YYYY-MM-DD hh:mm" in UTC. */
function utcStamp(iso: string): string {
  return new Date(iso).toISOString().slice(0, 16).replace('T', ' ');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 4, 10:51 UTC". A comment is read days later, by people in any zone, so a bare clock time is not enough. */
export function utcSince(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.toISOString().slice(11, 16)} UTC`;
}

function runLabel(r: RunRecord): string {
  return `${r.repo}, ${r.workItemKey ?? r.branch}`;
}

interface CreateGate { met: boolean; rule: string; reason: string }

function createGate(cause: Cause, runs: RunRecord[], failures: FailureRecord[], failing: RunRecord[]): CreateGate {
  const days = new Set(failing.map((r) => utcDayOf(r.startedAt))).size;
  const byDays = (threshold: number, rule: string): CreateGate => ({
    met: days >= threshold,
    rule,
    reason: `Seen on ${pluralize(days, 'day')}; an issue is filed on the ${ordinal(threshold)} separate day`,
  });
  switch (cause.kind) {
    case 'code_regression': {
      const reg = mainRegressionOf(runs, failures);
      const n = reg?.failing.length ?? 0;
      const sha = cause.firstBadSha ?? reg?.firstBad.sha ?? '';
      return {
        met: n >= REGRESSION_ISSUE_AT_MAIN_FAILURE,
        rule: `main failed ${pluralize(n, 'time')} in a row starting at commit ${sha7(sha)}`,
        reason: `main failed ${pluralize(n, 'time')} in a row; an issue is filed at the `
          + `${ordinal(REGRESSION_ISSUE_AT_MAIN_FAILURE)} failure in a row`,
      };
    }
    case 'environment_change':
      return {
        met: failing.length >= ENV_ISSUE_AT_FAILURE,
        rule: `the build machine caused ${pluralize(failing.length, 'failure')}`,
        reason: `Failed ${pluralize(failing.length, 'time')}; an issue is filed at the `
          + `${ordinal(ENV_ISSUE_AT_FAILURE)} failure`,
      };
    case 'recurring_flaky':
      return byDays(FLAKY_ISSUE_DAYS, `it failed at random on ${days} separate days`);
    case 'outside_outage':
      return byDays(OUTAGE_ISSUE_DAYS, `an outside service failed on ${days} separate days`);
    case 'unsure':
      return { met: false, rule: '', reason: 'Not sorted yet, so no issue is filed' };
  }
}

function describe(
  cause: Cause, runs: RunRecord[], failures: FailureRecord[], failing: RunRecord[], rule: string,
): string {
  const copy = KIND_COPY[cause.kind];
  const repos = new Set(failing.map((r) => r.repo)).size;
  const days = new Set(failing.map((r) => utcDayOf(r.startedAt))).size;
  const first = failing[0];
  const examples = failing.slice(0, MAX_EXAMPLE_RUNS).map((r) => `- run ${r.runId} (${runLabel(r)}): ${r.runUrl}`);
  return [
    `${copy.name}. ${copy.meaning}`,
    cause.kindEvidence,
    `First seen ${first ? utcStamp(first.startedAt) : '-'} UTC · ${pluralize(failing.length, 'failure')} · `
      + `${pluralize(repos, 'repo')} · ${pluralize(days, 'day')}`,
    ['Example runs:', ...examples].join('\n'),
    ['```', causeErrorLine(runs, failures), '```'].join('\n'),
    `Filed by ${BRAND.displayName} because: ${rule}.`,
  ].join('\n\n');
}

/**
 * The one comment rule (design 3.3), shared by issueActionsFor and the flush job. A comment lists the cause's
 * failures after the last comment, plus the main run that fixed a regression, up to `nowMs`. It is due when there is
 * something to list and either nothing was posted yet or COMMENT_WINDOW_MIN minutes have passed since the last one.
 * Time is event time: `nowMs` is the caller's clock (the flush job's wall clock, or the newest event in a replay),
 * and when it is left out it is the newest run the comment would list.
 */
export function pendingComment(
  cause: Cause, runs: RunRecord[], failures: FailureRecord[], lastCommentEventAt: string | null, nowMs?: number,
): { runs: RunRecord[]; due: boolean } {
  const sinceMs = lastCommentEventAt === null ? -Infinity : Date.parse(lastCommentEventAt);
  const untilMs = nowMs ?? Infinity;
  const fresh = (r: RunRecord): boolean => Date.parse(r.startedAt) > sinceMs && Date.parse(r.startedAt) <= untilMs;
  const pending = failingRunsOfCause(runs, failures).filter(fresh);
  if (cause.kind === 'code_regression' && cause.fixedSha !== null) {
    const fixRun = sortRunsByEventTime(runs.filter((r) =>
      r.status === 'passed' && r.branch === r.defaultBranch && r.sha === cause.fixedSha))[0];
    if (fixRun && fresh(fixRun)) pending.push(fixRun);
  }
  const sorted = sortRunsByEventTime(pending);
  const newest = sorted[sorted.length - 1];
  if (!newest) return { runs: sorted, due: false };
  const clockMs = nowMs ?? Date.parse(newest.startedAt);
  return { runs: sorted, due: sinceMs === -Infinity || clockMs - sinceMs >= COMMENT_WINDOW_MIN * MINUTE_MS };
}

export function issueActionsFor(
  cause: Cause, runs: RunRecord[], failures: FailureRecord[], lastCommentEventAt: string | null,
): IssueAction[] {
  const failing = failingRunsOfCause(runs, failures);
  const actions: IssueAction[] = [];
  let reason = '';

  // "Now" is the newest event we have seen, never the wall clock, so a replay gives the same banner.
  const nowMs = Math.max(...runs.map((r) => Date.parse(r.startedAt)));
  const bannerWindowMs = BANNER_WINDOW_HOURS * 60 * MINUTE_MS;
  if (cause.kind === 'outside_outage' && failing.some((r) => nowMs - Date.parse(r.startedAt) <= bannerWindowMs)) {
    actions.push({ type: 'banner', causeId: cause.id });
  }

  if (cause.jiraKey === null) {
    const gate = createGate(cause, runs, failures, failing);
    if (gate.met) {
      const commit = cause.kind === 'code_regression' && cause.firstBadSha
        ? ` (commit ${sha7(cause.firstBadSha)})` : '';
      // The description already lists these failures, so the first comment must start after the newest one.
      const newest = sortRunsByEventTime(failing).at(-1);
      actions.push({
        type: 'create', causeId: cause.id, summary: `${cause.title}${commit}`,
        description: describe(cause, runs, failures, failing, gate.rule),
        throughEventAt: newest ? newest.startedAt : cause.firstSeenAt,
      });
    } else {
      reason = gate.reason;
    }
  } else {
    const c = pendingComment(cause, runs, failures, lastCommentEventAt);
    if (c.runs.length === 0) {
      reason = `No new failures since the last comment on ${cause.jiraKey}`;
    } else if (!c.due) {
      reason = `The next comment on ${cause.jiraKey} waits until ${COMMENT_WINDOW_MIN} minutes after the last one`;
    } else {
      actions.push({
        type: 'comment', causeId: cause.id, jiraKey: cause.jiraKey,
        runIds: c.runs.map((r) => r.id), throughEventAt: c.runs[c.runs.length - 1].startedAt,
      });
    }
  }

  if (actions.length === 0) actions.push({ type: 'none', causeId: cause.id, reason });
  return actions;
}

/** The Jira comment text for a batched comment action (posted by WP-F2). */
export function commentTextFor(action: CommentAction, cause: Cause, runs: RunRecord[]): string {
  const ids = new Set(action.runIds);
  const included = sortRunsByEventTime(runs.filter((r) => ids.has(r.id)));
  const fixRun = included.find((r) => r.status === 'passed' && r.sha === cause.fixedSha);
  const failed = included.filter((r) => r.status === 'failed');
  const lines: string[] = [];
  if (fixRun) lines.push(`Passed on main at commit ${sha7(fixRun.sha)}.`);
  if (failed.length > 0) {
    const listed = failed.slice(0, MAX_EXAMPLE_RUNS).map((r) => `run ${r.runId} (${runLabel(r)})`);
    const rest = failed.length - listed.length;
    const list = listed.join(', ') + (rest > 0 ? `, and ${rest} more` : '');
    const what = failed.length === 1 ? 'failure' : 'failures';
    lines.push(`${failed.length} more ${what} from this cause since ${utcSince(included[0].startedAt)}: ${list}`);
  }
  return lines.join('\n');
}
