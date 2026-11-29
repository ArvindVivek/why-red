// processRun and replay end to end, on a miniature week that replays scenarios S1, S2, S3, S4, S6 and S9
// (build-plan 4.3) from realistic log tails. Times are UTC; day 1 is 2026-11-16.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Cause, CauseAI, IngestPayload, IssueAction, Verdict } from '../../src/contracts';
import { rulesOnlyCauseAi } from '../../src/ai/rulesOnlyCauseAi';
import { extractFailures } from '../../src/engine/extract';
import { processRun } from '../../src/engine/pipeline';
import { replay, runRecordOf, type ReplayResult } from '../../src/engine/replay';
import { rulesHash, rulesHashOf, rulesInput } from '../../src/engine/rulesHash';
import { memoryStore, type MemoryStore } from '../../src/store/memoryStore';

const at = (day: number, hhmm: string): string => `2026-11-${15 + day}T${hhmm}:00.000Z`;
const sha = (head: string): string => head.padEnd(40, '0');

const SHA_142 = sha('a142');
const SHA_150 = sha('9f3e1c2'); // S2: the commit that breaks tax rounding, later merged to main
const SHA_155 = sha('a155');
const SHA_157 = sha('a157');
const SHA_160 = sha('a160');
const SHA_FIX = sha('c4d5e6f'); // S4: the fix on main

function tscLog(t: string, tempId: string): string {
  return [
    `${t} ##[group]Run npm run typecheck`,
    `${t} shell: /usr/bin/bash -e {0}`,
    `${t} ##[endgroup]`,
    `${t} /home/runner/work/_temp/${tempId}.sh: line 1: tsc: command not found`,
    `${t} ##[error]Process completed with exit code 127.`,
  ].join('\n');
}

function pytestLog(duration: string): string {
  return [
    '============================= test session starts ==============================',
    'platform linux -- Python 3.12.7, pytest-8.3.3, pluggy-1.5.0',
    'rootdir: /home/runner/work/billing/billing',
    'collected 8 items', '',
    'tests/test_tax.py ..F.....                                               [100%]', '',
    '=================================== FAILURES ===================================',
    '______________________________ test_round_half_up ______________________________', '',
    '    def test_round_half_up():',
    '>       assert round_tax(Decimal("1.045")) == Decimal("1.05")',
    "E       AssertionError: assert Decimal('1.04') == Decimal('1.05')",
    "E        +  where Decimal('1.04') = round_tax(Decimal('1.045'))", '',
    'tests/test_tax.py:12: AssertionError',
    '=========================== short test summary info ============================',
    "FAILED tests/test_tax.py::test_round_half_up - AssertionError: assert Decimal('1.04') == Decimal('1.05')",
    `============================== 1 failed in ${duration} ===============================`,
  ].join('\n');
}

function dockerLog(t: string): string {
  return [
    `${t} Unable to find image 'postgres:16' locally`,
    `${t} docker: Error response from daemon: toomanyrequests: You have reached your pull rate limit. You may `
      + 'increase the limit by authenticating and upgrading: https://www.docker.com/increase-rate-limit.',
    `${t} See 'docker run --help'.`,
    `${t} ##[error]Process completed with exit code 125.`,
  ].join('\n');
}

const TSC_LINE = '<tmp>: line 1: tsc: command not found';
const TAX_LINE = "AssertionError: assert Decimal('1.04') == Decimal('1.05')";

type Over = Partial<IngestPayload> & Pick<IngestPayload, 'repo' | 'runId' | 'status' | 'startedAt'>;

function payload(over: Over): IngestPayload {
  const job = { 'shop-web': 'build', billing: 'test', 'shop-api': 'docker' }[over.repo] ?? 'build';
  return {
    ci: 'github', branch: 'main', defaultBranch: 'main', sha: sha(`e${over.runId}`), branchShas: [], job,
    attempt: 1, runUrl: `https://github.com/acme/${over.repo}/actions/runs/${over.runId}`,
    runnerImage: 'ubuntu-24.04', prNumber: null, prOpenedAt: null, ...over,
  };
}

function branch(key: string, slug: string, head: string, prNumber: number, prOpenedAt: string | null) {
  return { branch: `feature/${key}-${slug}`, sha: head, branchShas: [head], prNumber, prTarget: 'main', prOpenedAt };
}

const WEEK: IngestPayload[] = [
  // Day 1: everything green on the old runner image.
  payload({ repo: 'shop-web', runId: '4401', status: 'passed', startedAt: at(1, '09:00') }),
  payload({ repo: 'billing', runId: '5001', status: 'passed', startedAt: at(1, '09:00'), sha: sha('b0b0b0b') }),
  payload({ repo: 'shop-api', runId: '6001', status: 'passed', startedAt: at(1, '09:00') }),
  // S6, day 2: Docker Hub rate limit, simulated for the demo, then green again.
  payload({ repo: 'shop-api', runId: '6002', status: 'failed', startedAt: at(2, '10:00'), simulated: true,
    logTail: dockerLog('2026-11-17T10:00:01.1234567Z') }),
  payload({ repo: 'shop-api', runId: '6003', status: 'failed', startedAt: at(2, '11:00'), simulated: true,
    logTail: dockerLog('2026-11-17T11:00:02.7654321Z') }),
  payload({ repo: 'shop-api', runId: '6004', status: 'passed', startedAt: at(2, '15:00') }),
  // S1, day 3: the runner image moves to ubuntu-26.04 at 09:30, which has no tsc.
  payload({ repo: 'shop-web', runId: '4412', status: 'failed', startedAt: at(3, '09:58'), runnerImage: 'ubuntu-26.04',
    logTail: tscLog('2026-11-18T09:58:11.0000001Z', '3f2a9c1e-5b7d-4e8a-9c0f-1a2b3c4d5e6f') }),
  payload({ repo: 'shop-web', runId: '4419', status: 'failed', startedAt: at(3, '10:12'), runnerImage: 'ubuntu-26.04',
    ...branch('SHOP-142', 'coupon-field', SHA_142, 142, at(3, '10:05')),
    logTail: tscLog('2026-11-18T10:12:40.5550000Z', '8b1d4e2f-0a9c-4f7e-b6d5-c4b3a2918070') }),
  payload({ repo: 'shop-web', runId: '4420', status: 'failed', startedAt: at(3, '10:30'), runnerImage: 'ubuntu-26.04',
    logTail: tscLog('2026-11-18T10:30:05.1000000Z', '0c9d8e7f-6a5b-4c3d-2e1f-0a9b8c7d6e5f') }),
  // S2, day 3: SHOP-150's own commit breaks tax rounding.
  payload({ repo: 'billing', runId: '5005', status: 'failed', startedAt: at(3, '11:40'),
    ...branch('SHOP-150', 'tax-rounding', SHA_150, 150, at(3, '11:00')), logTail: pytestLog('0.21s') }),
  // S3, day 4: 9f3e1c2 merges to main at 09:00 and main fails twice; SHOP-155 fails the same way after.
  payload({ repo: 'billing', runId: '5010', status: 'failed', startedAt: at(4, '09:00'), sha: SHA_150,
    logTail: pytestLog('0.19s') }),
  payload({ repo: 'billing', runId: '5011', status: 'failed', startedAt: at(4, '09:30'), sha: sha('d1d1d1d'),
    logTail: pytestLog('0.22s') }),
  payload({ repo: 'billing', runId: '5015', status: 'failed', startedAt: at(4, '09:45'),
    ...branch('SHOP-155', 'invoice-pdf', SHA_155, 155, null), logTail: pytestLog('0.20s') }),
  // S4, day 5: c4d5e6f fixes main at 10:00; SHOP-157, still on the old base, fails after.
  payload({ repo: 'billing', runId: '5020', status: 'passed', startedAt: at(5, '10:00'), sha: SHA_FIX }),
  payload({ repo: 'billing', runId: '5022', status: 'failed', startedAt: at(5, '10:20'),
    ...branch('SHOP-157', 'refund-total', SHA_157, 157, null), logTail: pytestLog('0.18s') }),
  // S9, day 5: one more tsc failure on SHOP-160, long after the Bug was filed.
  payload({ repo: 'shop-web', runId: '4440', status: 'failed', startedAt: at(5, '10:40'), runnerImage: 'ubuntu-26.04',
    ...branch('SHOP-160', 'wishlist', SHA_160, 160, at(5, '10:35')),
    logTail: tscLog('2026-11-20T10:40:09.0000000Z', '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d') }),
];

const ai = (): CauseAI => rulesOnlyCauseAi();
const recordId = (p: IngestPayload): string => runRecordOf(p, 'weekA').id;
const byRunId = new Map(WEEK.map((p) => [p.runId, p]));
const idOf = (runId: string): string => recordId(byRunId.get(runId) as IngestPayload);

async function play(payloads: IngestPayload[]): Promise<ReplayResult & { store: MemoryStore }> {
  const store = memoryStore();
  const out = await replay(payloads, ai(), store);
  return { ...out, store };
}

async function snapshot(r: ReplayResult & { store: MemoryStore }) {
  return {
    causes: await r.store.causes(), verdicts: await r.store.allVerdicts(), comments: await r.store.commentLog(),
    runs: await r.store.runs({}), failures: await r.store.failures({}), actions: r.actions, emitted: r.verdicts,
  };
}

async function causeOf(store: MemoryStore, line: string): Promise<Cause> {
  const f = (await store.failures({})).find((x) => x.errorLine.startsWith(line));
  const c = f ? await store.causeBySignature(f.signatureHash) : null;
  if (!c) throw new Error(`no cause for ${line}`);
  return c;
}

const ofType = <T extends IssueAction['type']>(actions: IssueAction[], type: T) =>
  actions.filter((a): a is Extract<IssueAction, { type: T }> => a.type === type);

describe('pipeline: the miniature week', async () => {
  const week = await play(WEEK);
  const { store } = week;
  const tsc = await causeOf(store, TSC_LINE);
  const tax = await causeOf(store, TAX_LINE);
  const docker = await causeOf(store, 'docker: Error response');
  const verdictOf = async (key: string): Promise<Verdict> => (await store.latestVerdict(key)) as Verdict;

  it('finds three causes with the right kinds and states', async () => {
    const live = (await store.causes()).filter((c) => c.signatureHashes.length > 0);
    expect(live.map((c) => c.id).sort()).toEqual([docker.id, tax.id, tsc.id].sort());
    expect(tsc).toMatchObject({ kind: 'environment_change', state: 'open', failureCount: 4, repoCount: 1,
      dayCount: 2, title: `\`${TSC_LINE}\` in 1 repo`, titleSource: 'rules',
      kindEvidence: `\`${TSC_LINE}\`; runner changed from ubuntu-24.04 to ubuntu-26.04` });
    expect(tax).toMatchObject({ kind: 'code_regression', state: 'fixed', firstBadSha: SHA_150, fixedSha: SHA_FIX,
      kindEvidence: 'Started on main at commit 9f3e1c2; main passed at b0b0b0b just before', failureCount: 5 });
    expect(docker).toMatchObject({ kind: 'outside_outage', state: 'quiet', simulated: true, jiraKey: null,
      failureCount: 2, dayCount: 1 });
    expect(tsc.simulated).toBe(false);
  });

  it('gives cause ids from the first signature and stores one run per payload', async () => {
    for (const c of [tsc, tax, docker]) expect(c.id).toBe(`c-${c.signatureHashes[0]}`);
    expect(await store.runs({})).toHaveLength(WEEK.length);
    expect(await store.failures({})).toHaveLength(11);
  });

  it('S1: SHOP-142 is not yours, proven by main run 4412 before the PR opened', async () => {
    const first = week.verdicts.find((v) => v.runId === idOf('4419')) as Verdict;
    expect(first).toMatchObject({
      verdict: 'not_yours', evidenceType: 'main_before_pr', evidenceRunId: idOf('4412'),
      evidenceText: 'Also failed on main at 09:58 (run 4412), before your PR was opened.',
      nextStep: 'The build machine changed. No change needed in your code.', causeIds: [tsc.id],
    });
    // Once the Bug exists, the next recompute points at it.
    expect(await verdictOf('SHOP-142')).toMatchObject({ verdict: 'not_yours', evidenceRunId: idOf('4412'),
      nextStep: 'The build machine changed. Follow EVAL-1. No change needed in your code.' });
  });

  it('S1: files the build machine Bug at the 3rd failure, run 4420', () => {
    const creates = ofType(week.actions, 'create');
    const firstTsc = week.actions.findIndex((a) => a.type === 'create' && a.causeId === tsc.id);
    expect(firstTsc).toBeGreaterThanOrEqual(0);
    expect(creates.filter((a) => a.causeId === tsc.id)).toHaveLength(1);
    const create = creates.find((a) => a.causeId === tsc.id);
    expect(create).toMatchObject({ summary: `\`${TSC_LINE}\` in 1 repo`, throughEventAt: at(3, '10:30') });
    expect(tsc.jiraKey).toBe('EVAL-1');
  });

  it('S2: SHOP-150 is possibly yours, pointing at its own commit', async () => {
    expect(await verdictOf('SHOP-150')).toMatchObject({
      verdict: 'possibly_yours', evidenceType: null, evidenceRunId: null,
      evidenceText: "First failed on your commit 9f3e1c2 at 11:40. Not seen anywhere your change can't be.",
      nextStep: `Look at your commit 9f3e1c2 first. Error: \`${TAX_LINE}\`.`, causeIds: [tax.id],
    });
  });

  it('S3: main fails twice from 9f3e1c2, so one Bug names the commit', () => {
    const creates = ofType(week.actions, 'create').filter((a) => a.causeId === tax.id);
    expect(creates).toHaveLength(1);
    expect(creates[0].summary).toBe(`\`${TAX_LINE}\` in 1 repo (commit 9f3e1c2)`);
    expect(creates[0].throughEventAt).toBe(at(4, '09:30'));
    expect(creates[0].description).toContain('main failed 2 times in a row starting at commit 9f3e1c2');
    expect(tax.jiraKey).toBe('EVAL-2');
  });

  it('S3: SHOP-155 is not yours, proven by main failing before its run', () => {
    const v = week.verdicts.find((x) => x.runId === idOf('5015')) as Verdict;
    expect(v).toMatchObject({
      verdict: 'not_yours', evidenceType: 'main_before_run', evidenceRunId: idOf('5010'),
      evidenceText: "Also failed on main at 09:00 (run 5010), on a commit that does not include your branch's changes.",
      nextStep: 'Main broke at commit 9f3e1c2. Follow EVAL-2. No change needed in your code.',
    });
  });

  it('S4: after the fix, SHOP-157 on the old base is told to update from main', async () => {
    expect(await verdictOf('SHOP-157')).toMatchObject({
      verdict: 'not_yours', evidenceType: 'main_before_run', evidenceRunId: idOf('5010'),
      nextStep: 'Fixed on main at commit c4d5e6f. Update your branch from main, then rerun.',
    });
    // The fix run is reported on the Bug once.
    const fixComment = ofType(week.actions, 'comment').filter((a) => a.causeId === tax.id);
    expect(fixComment).toEqual([{ type: 'comment', causeId: tax.id, jiraKey: 'EVAL-2',
      runIds: [idOf('5015'), idOf('5020')], throughEventAt: at(5, '10:00') }]);
  });

  it('S6: the rate limit on one day shows a banner and files no issue', () => {
    expect(ofType(week.actions, 'banner').every((a) => a.causeId === docker.id)).toBe(true);
    expect(ofType(week.actions, 'banner').length).toBeGreaterThan(0);
    expect(ofType(week.actions, 'create').some((a) => a.causeId === docker.id)).toBe(false);
    const firstDocker = week.actions.find((a) => a.causeId === docker.id);
    expect(firstDocker).toEqual({ type: 'banner', causeId: docker.id });
  });

  it('S9: the late tsc failure adds one comment to the Bug and no new issue', async () => {
    expect(ofType(week.actions, 'comment').filter((a) => a.causeId === tsc.id)).toEqual([{ type: 'comment',
      causeId: tsc.id, jiraKey: 'EVAL-1', runIds: [idOf('4440')], throughEventAt: at(5, '10:40') }]);
    expect(new Set(ofType(week.actions, 'create').map((a) => a.causeId))).toEqual(new Set([tsc.id, tax.id]));
    expect(await verdictOf('SHOP-160')).toMatchObject({
      verdict: 'not_yours', evidenceType: 'main_before_pr', evidenceRunId: idOf('4412'),
      nextStep: 'The build machine changed. Follow EVAL-1. No change needed in your code.',
    });
    expect(await store.commentLog()).toEqual([
      { causeId: tsc.id, throughEventAt: at(3, '10:30'), runCount: 0 },
      { causeId: tax.id, throughEventAt: at(4, '09:30'), runCount: 0 },
      { causeId: tax.id, throughEventAt: at(5, '10:00'), runCount: 2 },
      { causeId: tsc.id, throughEventAt: at(5, '10:40'), runCount: 1 },
    ]);
  });

  it('never gives a verdict to a main run', async () => {
    const mainIds = new Set((await store.runs({ branch: 'main' })).map((r) => r.id));
    expect((await store.allVerdicts()).some((v) => mainIds.has(v.runId))).toBe(false);
  });

  it('gives the same causes, actions and verdicts for reversed input', async () => {
    const reversed = await play([...WEEK].reverse());
    expect(await snapshot(reversed)).toEqual(await snapshot(week));
  });

  it('gives the same causes, actions and verdicts for shuffled input (1,000 orders)', async () => {
    const expected = await snapshot(week);
    await fc.assert(fc.asyncProperty(
      fc.shuffledSubarray(WEEK, { minLength: WEEK.length, maxLength: WEEK.length }),
      async (order) => {
        expect(await snapshot(await play(order))).toEqual(expected);
      },
    ), { numRuns: 1000 });
  });
});

describe('processRun', () => {
  it('stores the same payload once: a repeat returns nothing and writes nothing', async () => {
    const store = memoryStore();
    const p = WEEK.find((x) => x.runId === '4412') as IngestPayload;
    const first = await processRun(store, ai(), runRecordOf(p, 'weekA'), extractFailures(p));
    expect(first.causeIds).toHaveLength(1);
    const causesBefore = await store.causes();
    const again = await processRun(store, ai(), runRecordOf(p, 'weekA'), extractFailures(p));
    expect(again).toEqual({ causeIds: [], actions: [], verdicts: [] });
    expect(await store.runs({})).toHaveLength(1);
    expect(await store.failures({})).toHaveLength(1);
    expect(await store.causes()).toEqual(causesBefore);
  });

  it('gives failures deterministic ids and never stores failures for a passed run', async () => {
    const store = memoryStore();
    const p = WEEK.find((x) => x.runId === '4419') as IngestPayload;
    await processRun(store, ai(), runRecordOf(p, 'weekA'), extractFailures(p));
    expect((await store.failures({})).map((f) => f.id)).toEqual([`${recordId(p)}#0`]);
    const passed = { ...p, runId: '4499', status: 'passed' as const };
    await processRun(store, ai(), runRecordOf(passed, 'weekA'), extractFailures(p));
    expect(await store.failures({ runId: recordId(passed) })).toEqual([]);
  });

  it('asks the AI to name a cause only when its signatures change', async () => {
    let names = 0;
    const counting: CauseAI = {
      sameCause: (a, b) => rulesOnlyCauseAi().sameCause(a, b),
      nameCause: async () => {
        names += 1;
        return { title: `AI title ${names}`, source: 'ai' };
      },
    };
    const store = memoryStore();
    const tscRuns = WEEK.filter((p) => p.logTail?.includes('tsc: command not found'));
    for (const p of tscRuns) await processRun(store, counting, runRecordOf(p, 'weekA'), extractFailures(p));
    expect(names).toBe(1);
    const [c] = await store.causes();
    expect(c).toMatchObject({ title: 'AI title 1', titleSource: 'ai' });
  });

  it('falls back to the rules title when naming fails', async () => {
    const broken: CauseAI = {
      sameCause: (a, b) => rulesOnlyCauseAi().sameCause(a, b),
      nameCause: () => Promise.reject(new Error('down')),
    };
    const store = memoryStore();
    const p = WEEK.find((x) => x.runId === '4412') as IngestPayload;
    const spy = console.error;
    console.error = () => {};
    try {
      await processRun(store, broken, runRecordOf(p, 'weekA'), extractFailures(p));
    } finally {
      console.error = spy;
    }
    expect((await store.causes())[0]).toMatchObject({ title: `\`${TSC_LINE}\` in 1 repo`, titleSource: 'rules' });
  });
});

describe('rulesHash', () => {
  it('is 16 hex characters and stable across calls', () => {
    expect(rulesHash()).toMatch(/^[0-9a-f]{16}$/);
    expect(rulesHash()).toBe(rulesHash());
    expect(rulesHashOf(rulesInput())).toBe(rulesHash());
  });

  it('ignores key order but changes when any rule input changes', () => {
    const input = rulesInput() as { constants: Record<string, unknown>; templates: Record<string, string>;
      patterns: { source: string }[]; prompts: Record<string, unknown> };
    expect(rulesHashOf(Object.fromEntries(Object.entries(input).reverse()))).toBe(rulesHash());
    const changed = [
      { ...input, constants: { ...input.constants, COMMENT_WINDOW_MIN: 31 } },
      { ...input, templates: { ...input.templates, 'next:environment_change': 'Changed.' } },
      { ...input, patterns: [{ ...input.patterns[0], source: 'changed' }, ...input.patterns.slice(1)] },
      { ...input, prompts: { ...input.prompts, AI_TITLE_MAX: 81 } },
    ];
    for (const c of changed) expect(rulesHashOf(c)).not.toBe(rulesHash());
  });

  it('covers every engine constant and both prompts, and renders the copy templates', () => {
    const input = rulesInput() as { constants: Record<string, unknown>; prompts: Record<string, unknown>;
      templates: Record<string, string> };
    expect(Object.keys(input.constants)).toEqual(expect.arrayContaining(['COMMENT_WINDOW_MIN',
      'REGRESSION_ISSUE_AT_MAIN_FAILURE', 'FAIL_TOGETHER_JACCARD', 'BANNER_WINDOW_HOURS']));
    expect(Object.keys(input.prompts)).toEqual(expect.arrayContaining(['SAME_CAUSE_PROMPT', 'NAME_CAUSE_PROMPT']));
    expect(input.templates.fixed).toBe('Fixed on main at commit 1234567. Update your branch from main, then rerun.');
    expect(input.templates.verdictEvidence).toBe('Also failed on main at 09:00 (run f1), before your PR was opened.');
  });
});

// The real Week A sample, once WP-D2 has built it.
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WEEK_A = join(ROOT, 'seed', 'weekA', 'payloads.json');

describe.runIf(existsSync(WEEK_A))('pipeline: Week A sample', async () => {
  const payloads = existsSync(WEEK_A) ? JSON.parse(readFileSync(WEEK_A, 'utf8')) as IngestPayload[] : [];
  const week = await play(payloads);

  it('S1: run 4419 is not yours, proven by main run 4412 before the PR opened', () => {
    const runs = new Map(payloads.map((p) => [recordId(p), p.runId]));
    const v = week.verdicts.find((x) => runs.get(x.runId) === '4419');
    expect(v).toBeDefined();
    expect(v?.verdict).toBe('not_yours');
    expect(v?.evidenceType).toBe('main_before_pr');
    expect(runs.get(v?.evidenceRunId ?? '')).toBe('4412');
  });

  it('gives the same result for reversed input', async () => {
    expect(await snapshot(await play([...payloads].reverse()))).toEqual(await snapshot(week));
  });
});
