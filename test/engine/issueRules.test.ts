import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { Cause, FailureRecord, IssueAction, RunRecord } from '../../src/contracts';
import { kindFor } from '../../src/engine/kinds';
import { commentTextFor, issueActionsFor, pendingComment, utcSince } from '../../src/engine/issueRules';

// ---- local fixtures ----
const T0 = Date.parse('2026-11-20T10:00:00Z');
const at = (min: number): string => new Date(T0 + min * 60_000).toISOString();
const DAY = 24 * 60;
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

const baseCause: Cause = {
  id: 'c1', kind: 'unsure', kindEvidence: '', title: 'Checkout total is wrong', titleSource: 'rules', state: 'open',
  jiraKey: null, firstSeenAt: at(0), updatedAt: at(0), firstBadSha: null, fixedSha: null, signatureHashes: ['aaaa'],
  joins: [], failureCount: 0, repoCount: 0, dayCount: 0, lastCommentEventAt: null, version: 1, simulated: false,
};

// What the pipeline does: compute the current kind first, then ask for actions.
function causeFor(runs: RunRecord[], failures: FailureRecord[], o: Partial<Cause> = {}): Cause {
  const k = kindFor(baseCause, runs, failures);
  return {
    ...baseCause, kind: k.kind, kindEvidence: k.evidence, firstBadSha: k.firstBadSha, fixedSha: k.fixedSha, ...o,
  };
}

function decide(runs: RunRecord[], failures: FailureRecord[], o: Partial<Cause> = {}, last: string | null = null) {
  return issueActionsFor(causeFor(runs, failures, o), runs, failures, last);
}

const types = (actions: IssueAction[]): string[] => actions.map((a) => a.type);

// Failing runs with a given class, one per listed minute offset, each on a PR branch so no other kind fires.
function failingRuns(offsets: number[], o: Partial<FailureRecord> = {}, ro: Partial<RunRecord> = {}) {
  const runs = offsets.map((m, i) => mkRun(String(4430 + i), {
    startedAt: at(m), branch: `SHOP-${150 + i}`, workItemKey: `SHOP-${150 + i}`, sha: sha(`b${i}`), ...ro,
  }));
  return { runs, failures: runs.map((r) => mkFail(r, o)) };
}

function regression(fixed = false) {
  const prev = mkRun('300', { status: 'passed', sha: sha('1111111'), startedAt: at(0) });
  const x = mkRun('301', { sha: sha('9f3e1c2'), startedAt: at(10) });
  const next = mkRun('302', { sha: sha('2222222'), startedAt: at(20) });
  const runs = [prev, x, next];
  if (fixed) runs.push(mkRun('303', { status: 'passed', sha: sha('7a7a7a7'), startedAt: at(90) }));
  return { runs, failures: [mkFail(x), mkFail(next)] };
}

describe('issueActionsFor: outside_outage', () => {
  const net = { patternClass: 'network' as const, errorLine: 'npm ERR! network ETIMEDOUT' };

  it('gives a banner and no issue on 1 day', () => {
    const { runs, failures } = failingRuns([0, 30, 60], net);
    expect(decide(runs, failures)).toEqual([{ type: 'banner', causeId: 'c1' }]);
  });

  it('gives one create on the 3rd separate day, after the banner', () => {
    const { runs, failures } = failingRuns([0, DAY, 2 * DAY], net);
    const actions = decide(runs, failures);
    expect(types(actions)).toEqual(['banner', 'create']);
    expect(actions[1]).toMatchObject({
      summary: 'Checkout total is wrong',
    });
    expect((actions[1] as Extract<IssueAction, { type: 'create' }>).description.split('\n').at(-1))
      .toBe('Filed by Why Red because: an outside service failed on 3 separate days.');
  });

  it('drops the banner once the last failure is more than 24 hours of event time old', () => {
    const { runs, failures } = failingRuns([0, DAY], net);
    const later = mkRun('9000', { status: 'passed', startedAt: at(2 * DAY + 1), branch: 'SHOP-1' });
    expect(decide([...runs, later], failures)).toEqual([
      { type: 'none', causeId: 'c1', reason: 'Seen on 2 days; an issue is filed on the 3rd separate day' },
    ]);
  });

  it('keeps the banner at exactly 24 hours', () => {
    const { runs, failures } = failingRuns([0], net);
    const later = mkRun('9000', { status: 'passed', startedAt: at(DAY), branch: 'SHOP-1' });
    expect(types(decide([...runs, later], failures))).toEqual(['banner']);
  });
});

describe('issueActionsFor: environment_change', () => {
  const tool = { patternClass: 'missing_tool' as const, errorLine: 'jq: command not found' };

  it('creates at the 3rd failing run, not the 2nd', () => {
    const two = failingRuns([0, 10], tool);
    expect(decide(two.runs, two.failures)).toEqual([
      { type: 'none', causeId: 'c1', reason: 'Failed 2 times; an issue is filed at the 3rd failure' },
    ]);
    const three = failingRuns([0, 10, 20], tool);
    const actions = decide(three.runs, three.failures);
    expect(types(actions)).toEqual(['create']);
    expect((actions[0] as Extract<IssueAction, { type: 'create' }>).description)
      .toContain('Build machine changed. Something on the build machine changed, like a missing tool.');
  });

  it('counts 14 failing tests in one run as one failure', () => {
    const { runs } = failingRuns([0, 10], tool);
    const failures = [
      ...Array.from({ length: 14 }, (_, i) => mkFail(runs[0], { ...tool, id: `t${i}`, testName: `test ${i}` })),
      mkFail(runs[1], tool),
    ];
    expect(types(decide(runs, failures))).toEqual(['none']);
  });
});

describe('issueActionsFor: recurring_flaky', () => {
  function flake(days: number[]) {
    const runs: RunRecord[] = [];
    days.forEach((d, i) => {
      const s = sha(`c${i}`);
      runs.push(mkRun(String(500 + 2 * i), { sha: s, branch: 'SHOP-3', startedAt: at(d * DAY) }));
      runs.push(mkRun(String(501 + 2 * i), { sha: s, branch: 'SHOP-3', startedAt: at(d * DAY + 5), status: 'passed' }));
    });
    return { runs, failures: runs.filter((r) => r.status === 'failed').map((r) => mkFail(r)) };
  }

  it('gets nothing for a flake on 1 day', () => {
    const { runs, failures } = flake([0]);
    expect(causeFor(runs, failures).kind).toBe('recurring_flaky');
    expect(decide(runs, failures)).toEqual([
      { type: 'none', causeId: 'c1', reason: 'Seen on 1 day; an issue is filed on the 2nd separate day' },
    ]);
  });

  it('gets one create once seen on 2 separate UTC days', () => {
    const { runs, failures } = flake([0, 1]);
    const actions = decide(runs, failures);
    expect(types(actions)).toEqual(['create']);
    const d = (actions[0] as Extract<IssueAction, { type: 'create' }>).description;
    expect(d).toContain('Commit c000000 both passed (run 501) and failed (run 500)');
    expect(d.endsWith('Filed by Why Red because: it failed at random on 2 separate days.')).toBe(true);
  });

  it('uses UTC calendar days, not 24-hour spans', () => {
    // 23:50 and 00:10 the next UTC day are two days although only 20 minutes apart.
    const { runs, failures } = flake([0.575, 0.59]);
    expect(runs.map((r) => r.startedAt.slice(0, 10))).toContain('2026-11-21');
    expect(types(decide(runs, failures))).toEqual(['create']);
  });
});

describe('issueActionsFor: code_regression', () => {
  it('waits on the 1st failing main run', () => {
    const { runs, failures } = regression();
    expect(decide(runs.slice(0, 2), failures.slice(0, 1))).toEqual([
      { type: 'none', causeId: 'c1', reason: 'Not sorted yet, so no issue is filed' },
    ]);
  });

  it('creates at the 2nd failing main run and names the commit', () => {
    const { runs, failures } = regression();
    const actions = decide(runs, failures);
    expect(types(actions)).toEqual(['create']);
    const create = actions[0] as Extract<IssueAction, { type: 'create' }>;
    expect(create.summary).toBe('Checkout total is wrong (commit 9f3e1c2)');
    expect(create.description).toBe([
      'Broke on main. A commit on main started this, and every run since fails.',
      'Started on main at commit 9f3e1c2; main passed at 1111111 just before',
      'First seen 2026-11-20 10:10 UTC · 2 failures · 1 repo · 1 day',
      'Example runs:\n- run 301 (shop-api, main): https://ci.example/run/301\n'
        + '- run 302 (shop-api, main): https://ci.example/run/302',
      '```\nexpected 3 to be 4\n```',
      'Filed by Why Red because: main failed 2 times in a row starting at commit 9f3e1c2.',
    ].join('\n\n'));
    expect(create.throughEventAt).toBe(at(20));
  });

  it('starts the first comment after the failures the Bug description already lists', () => {
    const { runs, failures } = regression();
    const create = decide(runs, failures)[0] as Extract<IssueAction, { type: 'create' }>;
    const later = mkRun('304', { sha: sha('3333333'), startedAt: at(60) });
    const filed = { ...causeFor(runs, failures), jiraKey: 'SHOP-9' };
    const actions = issueActionsFor(filed, [...runs, later], [...failures, mkFail(later)], create.throughEventAt);
    expect(actions).toEqual([
      { type: 'comment', causeId: filed.id, jiraKey: 'SHOP-9', runIds: [later.id], throughEventAt: at(60) },
    ]);
  });

  it('still creates for a fixed regression that met the threshold, and records fixedSha', () => {
    const { runs, failures } = regression(true);
    const c = causeFor(runs, failures);
    expect(c.fixedSha).toBe(sha('7a7a7a7'));
    expect(types(issueActionsFor(c, runs, failures, null))).toEqual(['create']);
  });

  it('comments with the fix run first once an issue exists', () => {
    const { runs, failures } = regression(true);
    const c = causeFor(runs, failures, { jiraKey: 'SC-1' });
    const actions = issueActionsFor(c, runs, failures, at(20));
    expect(actions).toEqual([
      { type: 'comment', causeId: 'c1', jiraKey: 'SC-1', runIds: ['r303'], throughEventAt: at(90) },
    ]);
    const text = commentTextFor(actions[0] as Extract<IssueAction, { type: 'comment' }>, c, runs);
    expect(text).toBe('Passed on main at commit 7a7a7a7.');
  });
});

describe('issueActionsFor: comments', () => {
  const issue = { jiraKey: 'SC-9', kind: 'environment_change' as const };

  it('comments on every failing run when no comment was logged yet', () => {
    const { runs, failures } = failingRuns([20, 0, 10]);
    expect(decide(runs, failures, issue)).toEqual([{
      type: 'comment', causeId: 'c1', jiraKey: 'SC-9', runIds: ['r4431', 'r4432', 'r4430'], throughEventAt: at(20),
    }]);
  });

  it('skips runs at or before the last comment and waits for 30 minutes of event time', () => {
    const { runs, failures } = failingRuns([0, 10, 39]);
    expect(decide(runs, failures, issue, at(10))).toEqual([{
      type: 'none', causeId: 'c1', reason: 'The next comment on SC-9 waits until 30 minutes after the last one',
    }]);
    expect(decide(runs, failures, issue, at(9))).toEqual([{
      type: 'comment', causeId: 'c1', jiraKey: 'SC-9', runIds: ['r4431', 'r4432'], throughEventAt: at(39),
    }]);
  });

  it('says there is nothing new when every run is covered', () => {
    const { runs, failures } = failingRuns([0, 10]);
    expect(decide(runs, failures, issue, at(10))).toEqual([
      { type: 'none', causeId: 'c1', reason: 'No new failures since the last comment on SC-9' },
    ]);
  });

  it('never comments closer than 30 minutes of event time in a stream of failures', () => {
    const offsets = Array.from({ length: 40 }, (_, i) => i * 7);
    const all = failingRuns(offsets);
    let last: string | null = at(-1);  // the create logged at the first run
    const commentTimes: number[] = [];
    for (let n = 1; n <= offsets.length; n += 1) {
      const runs = all.runs.slice(0, n);
      const actions = decide(runs, all.failures.slice(0, n), issue, last);
      const comment = actions.find((a) => a.type === 'comment');
      if (comment) {
        commentTimes.push(Date.parse(comment.throughEventAt));
        last = comment.throughEventAt;
      }
    }
    expect(commentTimes.length).toBeGreaterThan(5);
    const gaps = commentTimes.slice(1).map((t, i) => (t - commentTimes[i]) / 60_000);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(30);
  });
});

describe('pendingComment: the one 30-minute rule for the issue rules and the flush job', () => {
  const issue = { jiraKey: 'SC-9', kind: 'environment_change' as const };

  it('answers like issueActionsFor when the clock is the newest event, for any stream and last comment', () => {
    fc.assert(fc.property(
      fc.uniqueArray(fc.integer({ min: 0, max: 600 }), { minLength: 0, maxLength: 12 }),
      fc.option(fc.integer({ min: -60, max: 600 }), { nil: null }),
      (offsets, lastMin) => {
        const { runs, failures } = failingRuns(offsets);
        const last = lastMin === null ? null : at(lastMin);
        const cause = causeFor(runs, failures, issue);
        const actions = issueActionsFor(cause, runs, failures, last);
        const pending = pendingComment(cause, runs, failures, last);
        const comment = actions.find((a) => a.type === 'comment');
        expect(pending.due).toBe(comment !== undefined);
        if (comment) expect(pending.runs.map((r) => r.id)).toEqual(comment.runIds);
      },
    ), { numRuns: 300 });
  });

  it('with a wall clock, lists only runs up to now and waits 30 minutes from the last comment', () => {
    const { runs, failures } = failingRuns([0, 10, 50]);
    const cause = causeFor(runs, failures, issue);
    const now = Date.parse(at(39));
    expect(pendingComment(cause, runs, failures, at(5), now)).toEqual({ runs: [runs[1]], due: true });
    expect(pendingComment(cause, runs, failures, at(10), now)).toEqual({ runs: [], due: false });
    expect(pendingComment(cause, runs, failures, at(9), Date.parse(at(38)))).toEqual({ runs: [runs[1]], due: false });
    expect(pendingComment(cause, runs, failures, null, now).due).toBe(true);
  });
});

describe('commentTextFor', () => {
  it('dates the since time in UTC, so a reader in any zone or on a later day knows when', () => {
    expect(utcSince('2026-12-04T10:51:09Z')).toBe('Dec 4, 10:51 UTC');
    // Late evening in New York is already the next day in UTC; the comment names the UTC day.
    expect(utcSince('2026-12-31T23:59:00-05:00')).toBe('Jan 1, 04:59 UTC');
  });

  const issue = { jiraKey: 'SC-9', kind: 'environment_change' as const };

  it('lists runs with repo and work item key, or branch when there is none', () => {
    const { runs, failures } = failingRuns([30, 31, 32]);
    runs[1] = { ...runs[1], repo: 'cart', branch: 'main', workItemKey: null };
    const c = causeFor(runs, failures, issue);
    const action = issueActionsFor(c, runs, failures, null)[0] as Extract<IssueAction, { type: 'comment' }>;
    expect(commentTextFor(action, c, runs)).toBe(
      '3 more failures from this cause since Nov 20, 10:30 UTC: run 4430 (shop-api, SHOP-150), run 4431 (cart, main), '
      + 'run 4432 (shop-api, SHOP-152)',
    );
  });

  it('says "1 more failure" for one run', () => {
    const { runs, failures } = failingRuns([65]);
    const c = causeFor(runs, failures, issue);
    const action = issueActionsFor(c, runs, failures, null)[0] as Extract<IssueAction, { type: 'comment' }>;
    expect(commentTextFor(action, c, runs))
      .toBe('1 more failure from this cause since Nov 20, 11:05 UTC: run 4430 (shop-api, SHOP-150)');
  });

  it('lists at most 5 runs, then how many more', () => {
    const { runs, failures } = failingRuns([0, 1, 2, 3, 4, 5, 6]);
    const c = causeFor(runs, failures, issue);
    const action = issueActionsFor(c, runs, failures, null)[0] as Extract<IssueAction, { type: 'comment' }>;
    expect(commentTextFor(action, c, runs)).toBe(
      '7 more failures from this cause since Nov 20, 10:00 UTC: run 4430 (shop-api, SHOP-150), run 4431 (shop-api, SHOP-151), '
      + 'run 4432 (shop-api, SHOP-152), run 4433 (shop-api, SHOP-153), run 4434 (shop-api, SHOP-154), and 2 more',
    );
  });

  it('puts the fix line on its own line before new failures', () => {
    const { runs, failures } = regression(true);
    const pr = mkRun('4440', { branch: 'SHOP-150', workItemKey: 'SHOP-150', sha: sha('5555555'), startedAt: at(95) });
    const allRuns = [...runs, pr];
    const allFails = [...failures, mkFail(pr)];
    const c = causeFor(allRuns, allFails, { jiraKey: 'SC-1' });
    const action = issueActionsFor(c, allRuns, allFails, at(20))[0] as Extract<IssueAction, { type: 'comment' }>;
    expect(action.runIds).toEqual(['r303', 'r4440']);
    expect(commentTextFor(action, c, allRuns)).toBe(
      'Passed on main at commit 7a7a7a7.\n1 more failure from this cause since Nov 20, 11:30 UTC: run 4440 (shop-api, SHOP-150)',
    );
  });
});

describe('issueActionsFor: description and order', () => {
  it('lists at most 5 example run links', () => {
    const { runs, failures } = failingRuns([0, 1, 2, 3, 4, 5, 6], { patternClass: 'missing_tool' });
    const create = decide(runs, failures)[0] as Extract<IssueAction, { type: 'create' }>;
    expect(create.description.match(/https:\/\/ci\.example\/run\//g)).toHaveLength(5);
    expect(create.description).toContain('First seen 2026-11-20 10:00 UTC · 7 failures · 1 repo · 1 day');
  });

  it('gives identical actions for any input order', () => {
    const { runs, failures } = failingRuns([0, DAY, 2 * DAY, 2 * DAY + 3],
      { patternClass: 'network', errorLine: 'ECONNRESET' });
    const extra = mkRun('9001', { status: 'passed', startedAt: at(2 * DAY + 9), branch: 'SHOP-1' });
    const allRuns = [...runs, extra];
    const allFails = [...failures, mkFail(runs[3], { id: 'dup', testName: 'second test', patternClass: 'network' })];
    const c = causeFor(allRuns, allFails);
    const expected = issueActionsFor(c, allRuns, allFails, null);
    const expectedComment = issueActionsFor({ ...c, jiraKey: 'SC-2' }, allRuns, allFails, at(DAY));
    fc.assert(fc.property(
      fc.shuffledSubarray(allRuns, { minLength: allRuns.length }),
      fc.shuffledSubarray(allFails, { minLength: allFails.length }),
      (rs, fs) => {
        const cc = causeFor(rs, fs);
        expect(cc).toEqual(c);
        expect(issueActionsFor(cc, rs, fs, null)).toEqual(expected);
        expect(issueActionsFor({ ...cc, jiraKey: 'SC-2' }, rs, fs, at(DAY))).toEqual(expectedComment);
      },
    ));
    expect(types(expected)).toEqual(['banner', 'create']);
    expect(types(expectedComment)).toEqual(['banner', 'comment']);
  });
});
