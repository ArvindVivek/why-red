import { describe, expect, it } from 'vitest';
import type { Cause, CauseKind, FailureRecord, RunRecord } from '../../src/contracts';
import { hhmm, sameSha, verdictFor } from '../../src/engine/verdict';

const DAY = '2026-11-24';
const at = (time: string): string => `${DAY}T${time}:00.000Z`;

// Full 40-character shas, named by their first seven characters as the UI shows them.
const sha = (seven: string): string => seven.padEnd(40, '0');
const MAIN_SHA = sha('aaaaaaa');
const OWN_1 = sha('9f3e1c2');
const OWN_2 = sha('b7d8e9f');
const TSC = 'sig-tsc';
const JEST = 'sig-jest';
const TSC_LINE = "src/app.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.";

function run(runId: string, over: Partial<RunRecord> = {}): RunRecord {
  return {
    id: `run-${runId}`, idemKey: `idem-${runId}`, workItemKey: 'SC-42', source: 'weekA', receivedAt: at('23:59'),
    ci: 'github', repo: 'acme/web', branch: 'SC-42-retry', defaultBranch: 'main', sha: OWN_2,
    branchShas: [OWN_1, OWN_2], prNumber: 51, prTarget: 'main', prState: 'open', prOpenedAt: at('10:05'),
    job: 'build', attempt: 1, runId, runUrl: `https://ci.example/run/${runId}`, runnerImage: null,
    status: 'failed', startedAt: at('10:12'),
    ...over,
  };
}

function mainRun(runId: string, time: string, over: Partial<RunRecord> = {}): RunRecord {
  return run(runId, {
    branch: 'main', sha: MAIN_SHA, branchShas: [], prNumber: null, prTarget: null, prState: null, prOpenedAt: null,
    workItemKey: null, startedAt: at(time), ...over,
  });
}

function otherBranchRun(runId: string, time: string, over: Partial<RunRecord> = {}): RunRecord {
  return run(runId, {
    branch: 'SC-77-cache', sha: sha('ccccccc'), branchShas: [sha('ccccccc'), sha('ddddddd')], prNumber: 88,
    prOpenedAt: at('07:00'), workItemKey: 'SC-77', startedAt: at(time), ...over,
  });
}

function fail(r: RunRecord, signatureHash: string, errorLine = `error for ${signatureHash}`): FailureRecord {
  return {
    id: `${r.id}-${signatureHash}`, runId: r.id, testName: null, errorLine, patternClass: 'compile', frames: [],
    excerpt: errorLine, signatureHash,
  };
}

function cause(id: string, kind: CauseKind, signatureHashes: string[], over: Partial<Cause> = {}): Cause {
  return {
    id, kind, kindEvidence: '', title: id, titleSource: 'rules', state: 'open', jiraKey: null,
    firstSeenAt: at('00:00'), updatedAt: at('00:00'), firstBadSha: null, fixedSha: null, signatureHashes,
    joins: signatureHashes.map((s) => ({ signatureHash: s, joinedBy: 'exact' as const, reason: 'same signature' })),
    failureCount: 1, repoCount: 1, dayCount: 1, lastCommentEventAt: null, version: 1, simulated: false, ...over,
  };
}

interface World { runs: [RunRecord, string[]][]; causes?: Cause[] }

/** Builds the maps from (run, failing signatures) pairs and returns the verdict of the first run. */
function judge(w: World, errorLines: Record<string, string> = {}) {
  const failuresByRun = new Map<string, FailureRecord[]>();
  for (const [r, sigs] of w.runs) failuresByRun.set(r.id, sigs.map((s) => fail(r, s, errorLines[s])));
  const causeBySignature = new Map<string, Cause>();
  for (const c of w.causes ?? []) for (const s of c.signatureHashes) causeBySignature.set(s, c);
  const all = w.runs.map(([r]) => r);
  return verdictFor(all[0], all, failuresByRun, causeBySignature);
}

describe('verdictFor: the hero case', () => {
  const main4412 = mainRun('4412', '09:58');
  const branch4419 = run('4419');
  const regression = cause('cause-tsc', 'code_regression', [TSC], {
    firstBadSha: sha('a1b2c3d'), jiraKey: 'SC-12',
  });
  const hero = judge({ runs: [[branch4419, [TSC]], [main4412, [TSC]]], causes: [regression] });

  it('clears the developer with main_before_pr and run 4412', () => {
    expect(hero.verdict).toBe('not_yours');
    expect(hero.evidenceType).toBe('main_before_pr');
    expect(hero.evidenceRunId).toBe('run-4412');
  });

  it('shows the exact evidence line', () => {
    expect(hero.evidenceText).toBe('Also failed on main at 09:58 (run 4412), before your PR was opened.');
  });

  it('names the commit and the issue in the next step', () => {
    expect(hero.nextStep).toBe('Main broke at commit a1b2c3d. Follow SC-12. No change needed in your code.');
  });

  it('fills ids, work item and the event-time computedAt', () => {
    expect(hero.runId).toBe('run-4419');
    expect(hero.workItemKey).toBe('SC-42');
    expect(hero.causeIds).toEqual(['cause-tsc']);
    expect(hero.computedAt).toBe(at('10:12'));
  });

  it('tells the developer to update once main is fixed', () => {
    const fixed = { ...regression, fixedSha: sha('c4d5e6f'), state: 'fixed' as const };
    const v = judge({ runs: [[branch4419, [TSC]], [main4412, [TSC]]], causes: [fixed] });
    expect(v.nextStep).toBe('Fixed on main at commit c4d5e6f. Update your branch from main, then rerun.');
  });
});

describe('verdictFor: the regression on the author\'s own branch', () => {
  const ownFirst = run('5101', { sha: OWN_1, branchShas: [OWN_1], startedAt: at('11:40') });
  const latest = run('5108', { startedAt: at('12:30') });
  const main = mainRun('5090', '09:00');
  const own = cause('cause-own', 'code_regression', [TSC], { firstBadSha: OWN_1, jiraKey: 'SC-13' });

  it('stays possibly_yours even though main failed the same way before the PR', () => {
    const v = judge({ runs: [[latest, [TSC]], [ownFirst, [TSC]], [main, [TSC]]], causes: [own] }, { [TSC]: TSC_LINE });
    expect(v.verdict).toBe('possibly_yours');
    expect(v.evidenceType).toBeNull();
    expect(v.evidenceRunId).toBeNull();
    expect(v.evidenceText).toBe(
      "First failed on your commit 9f3e1c2 at 11:40. Not seen anywhere your change can't be.");
    expect(v.nextStep).toBe(`Look at your commit 9f3e1c2 first. Error: \`${TSC_LINE}\`.`);
  });

  it('applies the guard when the first bad sha is R\'s head and branchShas is empty', () => {
    const r = run('5108', { sha: OWN_1, branchShas: [] });
    const v = judge({ runs: [[r, [TSC]], [main, [TSC]]], causes: [own] });
    expect(v.verdict).toBe('possibly_yours');
  });

  it('applies the guard when the first bad sha is a 7-character prefix of a branch sha', () => {
    const shortSha = cause('cause-own', 'code_regression', [TSC], { firstBadSha: '9f3e1c2' });
    const v = judge({ runs: [[latest, [TSC]], [main, [TSC]]], causes: [shortSha] });
    expect(v.verdict).toBe('possibly_yours');
  });

  it('suggests a rerun when the same commit both passed and failed', () => {
    const passed = run('5102', { sha: OWN_1, status: 'passed', startedAt: at('11:50') });
    const v = judge({ runs: [[latest, [TSC]], [ownFirst, [TSC]], [passed, []]], causes: [own] });
    expect(v.nextStep).toBe('Your commit 9f3e1c2 both passed and failed, so this may fail at random. '
      + 'Rerun once; if it fails again, look at 9f3e1c2.');
  });

  it('ignores a pass of the same commit on another job', () => {
    const passed = run('5102', { sha: OWN_1, status: 'passed', job: 'lint', startedAt: at('11:50') });
    const v = judge({ runs: [[latest, [TSC]], [ownFirst, [TSC]], [passed, []]] }, { [TSC]: TSC_LINE });
    expect(v.nextStep).toBe(`Look at your commit 9f3e1c2 first. Error: \`${TSC_LINE}\`.`);
  });
});

describe('verdictFor: main_before_run', () => {
  const r = run('620', { prOpenedAt: null, startedAt: at('14:00') });

  it('clears with a main run before R when R has branch-only commits', () => {
    const v = judge({ runs: [[r, [TSC]], [mainRun('611', '13:20'), [TSC]]] });
    expect(v.verdict).toBe('not_yours');
    expect(v.evidenceType).toBe('main_before_run');
    expect(v.evidenceRunId).toBe('run-611');
    expect(v.evidenceText).toBe(
      "Also failed on main at 13:20 (run 611), on a commit that does not include your branch's changes.");
  });

  it('accepts a main run that started at the same time as R', () => {
    const v = judge({ runs: [[r, [TSC]], [mainRun('611', '14:00'), [TSC]]] });
    expect(v.evidenceType).toBe('main_before_run');
  });

  it('refuses a main run that started after R', () => {
    const v = judge({ runs: [[r, [TSC]], [mainRun('630', '14:01'), [TSC]]] });
    expect(v.verdict).toBe('possibly_yours');
  });

  it('refuses a main run on a commit from R\'s branch (already merged)', () => {
    const v = judge({ runs: [[r, [TSC]], [mainRun('611', '13:20', { sha: OWN_1 }), [TSC]]] });
    expect(v.verdict).toBe('possibly_yours');
  });

  it('refuses a main run on R\'s own head commit given as a short sha', () => {
    const v = judge({ runs: [[r, [TSC]], [mainRun('611', '13:20', { sha: 'b7d8e9f' }), [TSC]]] });
    expect(v.verdict).toBe('possibly_yours');
  });
});

describe('verdictFor: fallbacks (design 4.4)', () => {
  it('without branchShas, a main run before R but after the PR opened does not clear', () => {
    const r = run('700', { branchShas: [] });
    const v = judge({ runs: [[r, [TSC]], [mainRun('699', '10:06'), [TSC]]] });
    expect(v.verdict).toBe('possibly_yours');
    expect(v.evidenceText).toBe(
      "First failed on your commit b7d8e9f at 10:12. Not seen anywhere your change can't be.");
  });

  it('without branchShas, main_before_pr still fires', () => {
    const r = run('700', { branchShas: [] });
    const v = judge({ runs: [[r, [TSC]], [mainRun('690', '09:00'), [TSC]]] });
    expect(v.evidenceType).toBe('main_before_pr');
  });

  it('without branchShas, other_branch never fires', () => {
    const r = run('700', { branchShas: [] });
    const v = judge({ runs: [[r, [TSC]], [otherBranchRun('695', '10:01'), [TSC]]] });
    expect(v.verdict).toBe('possibly_yours');
  });

  it('without branchShas, other_repo still fires for a machine kind', () => {
    const r = run('700', { branchShas: [] });
    const other = mainRun('81', '08:00', { repo: 'acme/api' });
    const v = judge({ runs: [[r, [TSC]], [other, [TSC]]], causes: [cause('c-env', 'environment_change', [TSC])] });
    expect(v.evidenceType).toBe('other_repo');
  });

  it('without prOpenedAt, main_before_pr never fires and main_before_run takes over', () => {
    const r = run('700', { prOpenedAt: null });
    const v = judge({ runs: [[r, [TSC]], [mainRun('690', '09:00'), [TSC]]] });
    expect(v.evidenceType).toBe('main_before_run');
  });

  it('without prOpenedAt and branchShas, a main run never clears', () => {
    const r = run('700', { prOpenedAt: null, branchShas: [] });
    const v = judge({ runs: [[r, [TSC]], [mainRun('690', '09:00'), [TSC]]] });
    expect(v.verdict).toBe('possibly_yours');
  });

  it('main_before_pr is strict: a main run at the PR open time does not count', () => {
    const r = run('700', { branchShas: [] });
    const v = judge({ runs: [[r, [TSC]], [mainRun('699', '10:05'), [TSC]]] });
    expect(v.verdict).toBe('possibly_yours');
  });
});

describe('verdictFor: other_branch', () => {
  const r = run('800', { prOpenedAt: null });

  it('clears with another PR that shares none of R\'s commits', () => {
    const v = judge({ runs: [[r, [TSC]], [otherBranchRun('795', '10:01'), [TSC]]] });
    expect(v.verdict).toBe('not_yours');
    expect(v.evidenceType).toBe('other_branch');
    expect(v.evidenceRunId).toBe('run-795');
    expect(v.evidenceText).toBe(
      'Also failed on another branch at 10:01 (PR #88, run 795) that shares none of your commits.');
  });

  it('names the branch when the other run has no PR', () => {
    const e = otherBranchRun('795', '10:01', { prNumber: null, prTarget: null });
    const v = judge({ runs: [[r, [TSC]], [e, [TSC]]] });
    expect(v.evidenceText).toBe(
      'Also failed on another branch at 10:01 (SC-77-cache, run 795) that shares none of your commits.');
  });

  it('refuses a branch that shares a commit with R', () => {
    const e = otherBranchRun('795', '10:01', { branchShas: [sha('ccccccc'), OWN_1] });
    const v = judge({ runs: [[r, [TSC]], [e, [TSC]]] });
    expect(v.verdict).toBe('possibly_yours');
  });

  it('refuses a branch that contains R\'s head commit', () => {
    const e = otherBranchRun('795', '10:01', { branchShas: [sha('ccccccc'), OWN_2] });
    expect(judge({ runs: [[r, [TSC]], [e, [TSC]]] }).verdict).toBe('possibly_yours');
  });

  it('refuses a PR that targets a branch other than main', () => {
    const e = otherBranchRun('795', '10:01', { prTarget: 'release' });
    expect(judge({ runs: [[r, [TSC]], [e, [TSC]]] }).verdict).toBe('possibly_yours');
  });

  it('refuses a branch with no known branch shas', () => {
    const e = otherBranchRun('795', '10:01', { branchShas: [] });
    expect(judge({ runs: [[r, [TSC]], [e, [TSC]]] }).verdict).toBe('possibly_yours');
  });

  it('refuses a branch run that started after R', () => {
    const e = otherBranchRun('805', '10:30');
    expect(judge({ runs: [[r, [TSC]], [e, [TSC]]] }).verdict).toBe('possibly_yours');
  });

  it('refuses an earlier run on R\'s own branch', () => {
    const e = run('790', { sha: sha('eeeeeee'), startedAt: at('09:00') });
    expect(judge({ runs: [[r, [TSC]], [e, [TSC]]] }).verdict).toBe('possibly_yours');
  });
});

describe('verdictFor: other_repo', () => {
  const r = run('900', { prOpenedAt: null, branchShas: [] });
  const api = mainRun('812', '08:30', { repo: 'acme/api' });
  const cli = run('77', { repo: 'acme/cli', branch: 'feature', sha: sha('fffffff'), startedAt: at('09:10') });
  const apiLater = mainRun('815', '09:45', { repo: 'acme/api', sha: sha('1234567') });

  it('counts distinct other repos and names the earliest run', () => {
    const v = judge({
      runs: [[r, [TSC]], [cli, [TSC]], [apiLater, [TSC]], [api, [TSC]]],
      causes: [cause('c-env', 'environment_change', [TSC], { jiraKey: 'SC-20' })],
    });
    expect(v.verdict).toBe('not_yours');
    expect(v.evidenceType).toBe('other_repo');
    expect(v.evidenceRunId).toBe('run-812');
    expect(v.evidenceText).toBe('The same failure hit 2 other repos since 08:30 (for example acme/api run 812). '
      + 'Your change is not in those repos.');
    expect(v.nextStep).toBe('The build machine changed. Follow SC-20. No change needed in your code.');
  });

  it('says "1 other repo" for a single repo', () => {
    const v = judge({ runs: [[r, [TSC]], [api, [TSC]]], causes: [cause('c-out', 'outside_outage', [TSC])] });
    expect(v.evidenceText).toBe('The same failure hit 1 other repo since 08:30 (for example acme/api run 812). '
      + 'Your change is not in those repos.');
    expect(v.nextStep).toBe('An outside service is failing. Rerun later.');
  });

  it.each<CauseKind>(['code_regression', 'recurring_flaky', 'unsure'])('refuses a code kind: %s', (kind) => {
    const v = judge({ runs: [[r, [TSC]], [api, [TSC]]], causes: [cause('c', kind, [TSC])] });
    expect(v.verdict).toBe('possibly_yours');
  });

  it('refuses a signature with no cause yet', () => {
    expect(judge({ runs: [[r, [TSC]], [api, [TSC]]] }).verdict).toBe('possibly_yours');
  });
});

describe('verdictFor: exact signatures only', () => {
  const r = run('1000');
  const main = mainRun('990', '09:00');

  it('never counts another signature of the same cause joined by AI', () => {
    const joined = cause('c', 'code_regression', [TSC, JEST], {
      joins: [
        { signatureHash: TSC, joinedBy: 'exact', reason: 'same signature' },
        { signatureHash: JEST, joinedBy: 'ai', reason: 'looks alike' },
      ],
    });
    expect(judge({ runs: [[r, [TSC]], [main, [JEST]]], causes: [joined] }).verdict).toBe('possibly_yours');
  });

  it('never counts another signature of the same cause even when joined by failing together', () => {
    const joined = cause('c', 'environment_change', [TSC, JEST], {
      joins: [
        { signatureHash: TSC, joinedBy: 'exact', reason: 'same signature' },
        { signatureHash: JEST, joinedBy: 'fail_together', reason: 'fail together' },
      ],
    });
    const other = mainRun('70', '08:00', { repo: 'acme/api' });
    expect(judge({ runs: [[r, [TSC]], [other, [JEST]]], causes: [joined] }).verdict).toBe('possibly_yours');
  });

  it('ignores failure rows attached to a passed run', () => {
    const passedMain = mainRun('990', '09:00', { status: 'passed' });
    expect(judge({ runs: [[r, [TSC]], [passedMain, [TSC]]] }).verdict).toBe('possibly_yours');
  });
});

describe('verdictFor: several signatures', () => {
  const r = run('1100', { prOpenedAt: null });

  it('clears only when every signature has proof, and shows the strongest evidence', () => {
    const v = judge({
      runs: [[r, [TSC, JEST]], [otherBranchRun('1050', '08:00'), [TSC]], [mainRun('1090', '09:30'), [JEST]]],
    });
    expect(v.verdict).toBe('not_yours');
    expect(v.evidenceType).toBe('main_before_run');
    expect(v.evidenceRunId).toBe('run-1090');
  });

  it('adds the "k of n" line when only some signatures have proof', () => {
    const v = judge({ runs: [[r, [TSC, JEST]], [mainRun('1090', '09:30'), [JEST]]] });
    expect(v.verdict).toBe('possibly_yours');
    expect(v.evidenceText).toBe("First failed on your commit b7d8e9f at 10:12. Not seen anywhere your change can't be. "
      + '1 of 2 failures also happened on main.');
  });

  it('starts from the earliest branch run with an unexplained signature', () => {
    const early = run('1080', { sha: OWN_1, startedAt: at('09:40') });
    const earlier = run('1070', { sha: sha('0000aaa'), startedAt: at('09:10') });
    const v = judge({
      runs: [[r, [TSC, JEST]], [earlier, [JEST]], [early, [TSC]], [mainRun('1060', '09:00'), [JEST]]],
      causes: [cause('c-tsc', 'code_regression', [TSC], { jiraKey: 'SC-1' })],
    }, { [TSC]: TSC_LINE });
    expect(v.evidenceText).toBe("First failed on your commit 9f3e1c2 at 09:40. Not seen anywhere your change can't be. "
      + '1 of 2 failures also happened on main.');
    expect(v.nextStep).toBe(`Look at your commit 9f3e1c2 first. Error: \`${TSC_LINE}\`.`);
  });

  it('prefers main_before_pr over an earlier other_branch run', () => {
    const r2 = run('1100');
    const v = judge({
      runs: [[r2, [TSC]], [otherBranchRun('1001', '06:00'), [TSC]], [mainRun('1002', '09:59'), [TSC]]],
    });
    expect(v.evidenceType).toBe('main_before_pr');
    expect(v.evidenceRunId).toBe('run-1002');
  });

  it('breaks a time tie between evidence runs by the smaller id', () => {
    const v = judge({ runs: [[r, [TSC]], [mainRun('1092', '09:30'), [TSC]], [mainRun('1091', '09:30'), [TSC]]] });
    expect(v.evidenceRunId).toBe('run-1091');
  });
});

describe('verdictFor: other outcomes', () => {
  it('reports a passing latest run', () => {
    const r = run('1200', { status: 'passed', startedAt: at('16:07') });
    const v = judge({ runs: [[r, []], [mainRun('1199', '09:00'), [TSC]]] });
    expect(v).toEqual({
      runId: 'run-1200', workItemKey: 'SC-42', verdict: 'passing', evidenceType: null, evidenceRunId: null,
      evidenceText: 'Latest run 1200 passed at 16:07.', nextStep: '', causeIds: [], computedAt: at('16:07'),
    });
  });

  it('treats a failed run with no extracted failure as possibly yours', () => {
    const v = judge({ runs: [[run('1300', { workItemKey: null }), []], [mainRun('1299', '23:00'), [TSC]]] });
    expect(v.verdict).toBe('possibly_yours');
    expect(v.workItemKey).toBe('');
    expect(v.causeIds).toEqual([]);
    expect(v.evidenceText).toBe(
      "First failed on your commit b7d8e9f at 10:12. Not seen anywhere your change can't be.");
    expect(v.nextStep).toBe('Look at your commit b7d8e9f first.');
    expect(v.computedAt).toBe(at('23:00'));
  });

  it('gives the unsure next step when the cleared signature has no cause yet', () => {
    const v = judge({ runs: [[run('1400'), [TSC]], [mainRun('1390', '09:00'), [TSC]]] });
    expect(v.verdict).toBe('not_yours');
    expect(v.nextStep).toBe('This also fails without your change. No change needed in your code.');
  });

  it('gives the possibly-yours next step when the signature has no cause yet', () => {
    const v = judge({ runs: [[run('1500'), [TSC]]] }, { [TSC]: TSC_LINE });
    expect(v.nextStep).toBe(`Look at your commit b7d8e9f first. Error: \`${TSC_LINE}\`.`);
  });
});

describe('helpers', () => {
  it('formats UTC hours and minutes with zero padding', () => {
    expect(hhmm('2026-11-24T03:07:59.000Z')).toBe('03:07');
    expect(hhmm('2026-11-24T23:30:00-02:00')).toBe('01:30');
  });

  it('compares shas by full value or a 7+ character prefix', () => {
    expect(sameSha(OWN_1, '9f3e1c2')).toBe(true);
    expect(sameSha(OWN_1, '9F3E1C2')).toBe(true);
    expect(sameSha(OWN_1, '9f3e1c')).toBe(false);
    expect(sameSha(OWN_1, OWN_2)).toBe(false);
  });
});
