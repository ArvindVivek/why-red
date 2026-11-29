// The five safety properties of the verdict rule (build-plan 5.2), each at 1,000 random small worlds.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Cause, CauseKind, FailureRecord, RunRecord, Verdict } from '../../src/contracts';
import { verdictFor } from '../../src/engine/verdict';

const REPOS = ['acme/web', 'acme/api', 'acme/cli'];
const BRANCHES = ['main', 'feat-a', 'feat-b', 'feat-c', 'feat-d'];
// A small pool so branches overlap, main runs land on branch commits and first bad shas hit branch commits.
const SHA_POOL = ['1', '2', '3', '4', '5', '6', '7', '8'].map((d) => d.repeat(40));
const SIGS = ['sig-a', 'sig-b', 'sig-c', 'sig-d'];
const KINDS: CauseKind[] = ['code_regression', 'environment_change', 'recurring_flaky', 'outside_outage', 'unsure'];
const CODE_KINDS: CauseKind[] = ['code_regression', 'recurring_flaky', 'unsure'];
const CLEARING: ReadonlySet<CauseKind> = new Set<CauseKind>(['environment_change', 'outside_outage']);
const BASE = Date.parse('2026-11-23T00:00:00.000Z');
const THREE_DAYS_MIN = 3 * 24 * 60;
const iso = (minute: number): string => new Date(BASE + minute * 60_000).toISOString();

interface World { r: RunRecord; runs: RunRecord[]; failures: FailureRecord[]; causes: Cause[] }

const branchSpec = fc.record({
  branchShas: fc.subarray(SHA_POOL, { minLength: 0, maxLength: 3 }),
  prNumber: fc.option(fc.integer({ min: 1, max: 99 }), { nil: null }),
  prTarget: fc.constantFrom('main', 'release'),
  prOpenedMin: fc.option(fc.integer({ min: 0, max: THREE_DAYS_MIN }), { nil: null }),
});

const causeSpec = fc.option(fc.record({
  kind: fc.constantFrom(...KINDS),
  firstBadSha: fc.option(fc.constantFrom(...SHA_POOL), { nil: null }),
  shareWithPrevious: fc.boolean(),
  joinedBy: fc.constantFrom('exact' as const, 'fail_together' as const, 'ai' as const),
}), { nil: null });

const runSpec = fc.record({
  repo: fc.nat({ max: 2 }), branch: fc.nat({ max: 4 }), failed: fc.boolean(), minute: fc.nat({ max: THREE_DAYS_MIN }),
  shaPick: fc.nat({ max: 9 }), sigs: fc.subarray([0, 1, 2, 3]), job: fc.constantFrom('build', 'test'),
});
type RunSpec = typeof runSpec extends fc.Arbitrary<infer T> ? T : never;

const worldArb: fc.Arbitrary<World> = fc.record({
  repoCount: fc.integer({ min: 2, max: 3 }),
  branchCount: fc.integer({ min: 2, max: 4 }),
  sigCount: fc.integer({ min: 1, max: 4 }),
  branches: fc.array(branchSpec, { minLength: 5, maxLength: 5 }),
  causes: fc.array(causeSpec, { minLength: 4, maxLength: 4 }),
  rSpec: runSpec,
  rSigs: fc.subarray([0, 1, 2, 3], { minLength: 1 }),
  others: fc.array(runSpec, { minLength: 2, maxLength: 24 }),
}).map((g) => {
  const sigs = SIGS.slice(0, g.sigCount);
  const failures: FailureRecord[] = [];
  const makeRun = (index: number, s: RunSpec, forceBranch?: number, sigIdx?: number[]): RunRecord => {
    const id = `r${index}`;
    const repo = REPOS[s.repo % g.repoCount];
    const b = forceBranch ?? s.branch % (g.branchCount + 1);
    const spec = g.branches[b];
    const own = b === 0 ? [] : spec.branchShas;
    const head = own.length > 0 && s.shaPick >= SHA_POOL.length ? own[own.length - 1] : SHA_POOL[s.shaPick % 8];
    const failed = sigIdx ? true : s.failed;
    const r: RunRecord = {
      id, idemKey: `idem-${id}`, workItemKey: b === 0 ? null : `SC-${b}`, source: 'weekA', receivedAt: iso(0),
      ci: 'github', repo, branch: BRANCHES[b], defaultBranch: 'main', sha: head, branchShas: own,
      prNumber: b === 0 ? null : spec.prNumber, prTarget: b === 0 ? null : spec.prTarget, prState: null,
      prOpenedAt: b === 0 || spec.prOpenedMin === null ? null : iso(spec.prOpenedMin),
      job: s.job, attempt: 1, runId: String(4000 + index), runUrl: '', runnerImage: null,
      status: failed ? 'failed' : 'passed', startedAt: iso(s.minute),
    };
    if (failed) {
      for (const i of [...new Set((sigIdx ?? s.sigs).map((k) => k % g.sigCount))]) {
        failures.push({
          id: `${id}-f${i}`, runId: id, testName: null, errorLine: `error ${sigs[i]}`, patternClass: 'compile',
          frames: [], excerpt: '', signatureHash: sigs[i],
        });
      }
    }
    return r;
  };
  const rBranch = 1 + (g.rSpec.branch % g.branchCount);
  const r = makeRun(0, g.rSpec, rBranch, g.rSigs);
  const runs = [r, ...g.others.map((s, i) => makeRun(i + 1, s))];
  const causes: Cause[] = [];
  let previous: Cause | null = null;
  sigs.forEach((sig, i) => {
    const c = g.causes[i];
    if (!c) { previous = null; return; }
    if (c.shareWithPrevious && previous) {
      previous.signatureHashes.push(sig);
      previous.joins.push({ signatureHash: sig, joinedBy: c.joinedBy, reason: 'joined' });
      return;
    }
    previous = makeCause(`cause-${i}`, c.kind, [sig], c.kind === 'code_regression' ? c.firstBadSha : null);
    causes.push(previous);
  });
  return { r, runs, failures, causes };
});

function makeCause(id: string, kind: CauseKind, signatureHashes: string[], firstBadSha: string | null): Cause {
  return {
    id, kind, kindEvidence: '', title: id, titleSource: 'rules', state: 'open', jiraKey: null, firstSeenAt: iso(0),
    updatedAt: iso(0), firstBadSha, fixedSha: null, signatureHashes,
    joins: signatureHashes.map((s) => ({ signatureHash: s, joinedBy: 'exact' as const, reason: 'same signature' })),
    failureCount: 1, repoCount: 1, dayCount: 1, lastCommentEventAt: null, version: 1, simulated: false,
  };
}

function failureMap(failures: FailureRecord[]): Map<string, FailureRecord[]> {
  const m = new Map<string, FailureRecord[]>();
  for (const f of failures) m.set(f.runId, [...(m.get(f.runId) ?? []), f]);
  return m;
}

function causeMap(causes: Cause[]): Map<string, Cause> {
  const m = new Map<string, Cause>();
  for (const c of causes) for (const s of c.signatureHashes) m.set(s, c);
  return m;
}

function judge(w: World, causes = causeMap(w.causes)): Verdict {
  return verdictFor(w.r, w.runs, failureMap(w.failures), causes);
}

function signaturesOf(w: World, run: RunRecord): string[] {
  return [...new Set(w.failures.filter((f) => f.runId === run.id).map((f) => f.signatureHash))];
}

// Independent oracle: the evidence table of design 4.4, written out row by row. Generated shas are full length.
function provingTypes(w: World, e: RunRecord, sig: string, causes: Map<string, Cause>): string[] {
  const r = w.r;
  const t = (s: string) => Date.parse(s);
  if (e.id === r.id || e.status !== 'failed') return [];
  if (!w.failures.some((f) => f.runId === e.id && f.signatureHash === sig)) return [];
  if (e.repo === r.repo && e.branch === r.branch) return [];
  const mine = [r.sha, ...(r.branchShas ?? [])];
  if (mine.includes(e.sha)) return [];
  const sameRepo = e.repo === r.repo;
  const eOnMain = e.branch === e.defaultBranch;
  const rShas = r.branchShas ?? [];
  const eShas = e.branchShas ?? [];
  const types: string[] = [];
  if (sameRepo && eOnMain && r.prOpenedAt && t(e.startedAt) < t(r.prOpenedAt)) types.push('main_before_pr');
  if (sameRepo && eOnMain && t(e.startedAt) <= t(r.startedAt) && rShas.length > 0) types.push('main_before_run');
  if (sameRepo && !eOnMain && e.branch !== r.branch && (e.prTarget === e.defaultBranch || e.prNumber == null)
    && rShas.length > 0 && eShas.length > 0 && !eShas.some((s) => mine.includes(s))
    && t(e.startedAt) <= t(r.startedAt)) types.push('other_branch');
  const kind = causes.get(sig)?.kind;
  if (!sameRepo && kind && CLEARING.has(kind)) types.push('other_repo');
  return types;
}

const NUM_RUNS = { numRuns: 1000 };

describe('verdictFor properties (build-plan 5.2)', () => {
  it('1. no proof, no clearing', () => {
    fc.assert(fc.property(worldArb, (w) => {
      const causes = causeMap(w.causes);
      const v = judge(w, causes);
      if (v.verdict !== 'not_yours') return true;
      const sigs = signaturesOf(w, w.r);
      const everyProved = sigs.length > 0
        && sigs.every((s) => w.runs.some((e) => provingTypes(w, e, s, causes).length > 0));
      const shown = w.runs.find((e) => e.id === v.evidenceRunId);
      const shownProves = !!shown && sigs.some((s) => provingTypes(w, shown, s, causes).includes(v.evidenceType ?? ''));
      return everyProved && shownProves;
    }), NUM_RUNS);
  });

  it('2. AI never clears', () => {
    const arb = worldArb.chain((w) => fc.tuple(
      fc.constant(w), fc.constantFrom(...CODE_KINDS), fc.option(fc.constantFrom(...SHA_POOL), { nil: null })));
    fc.assert(fc.property(arb, ([w, codeKind, firstBadSha]) => {
      const before = judge(w);
      const allAi = (c: Cause): Cause => ({ ...c, joins: c.joins.map((j) => ({ ...j, joinedBy: 'ai' as const })) });
      // Relabeling joins as AI must change nothing at all.
      const relabeled = judge(w, causeMap(w.causes.map(allAi)));
      if (JSON.stringify(relabeled) !== JSON.stringify(before)) return false;
      // AI merges every signature into one cause. Kind and first bad commit stay rules decisions, so the merge
      // keeps the most cautious of them: a machine kind only when every one of R's signatures already had one,
      // and an original first bad commit on R's own branch is carried over.
      const own = [w.r.sha, ...(w.r.branchShas ?? [])];
      const rCauses = signaturesOf(w, w.r).map((s) => causeMap(w.causes).get(s));
      const keepClearing = rCauses.every((c) => c && CLEARING.has(c.kind));
      const ownBad = rCauses.find((c) => c?.kind === 'code_regression' && own.includes(c.firstBadSha ?? ''));
      const kind = ownBad ? 'code_regression' : keepClearing ? 'environment_change' : codeKind;
      const bad = ownBad?.firstBadSha ?? (kind === 'code_regression' ? firstBadSha : null);
      const merged = allAi(makeCause('merged', kind,
        SIGS.filter((s) => w.failures.some((f) => f.signatureHash === s)), bad));
      const after = judge(w, causeMap([merged]));
      return !(before.verdict === 'possibly_yours' && after.verdict === 'not_yours');
    }), NUM_RUNS);
  });

  it('3. order-free', () => {
    const arb = worldArb.chain((w) => fc.tuple(
      fc.constant(w),
      fc.shuffledSubarray(w.runs, { minLength: w.runs.length, maxLength: w.runs.length }),
      fc.shuffledSubarray(w.failures, { minLength: w.failures.length, maxLength: w.failures.length }),
      fc.shuffledSubarray(w.causes, { minLength: w.causes.length, maxLength: w.causes.length }),
    ));
    fc.assert(fc.property(arb, ([w, runs, failures, causes]) => {
      const before = judge(w);
      const after = verdictFor(w.r, runs, failureMap(failures), causeMap(causes));
      expect(after).toEqual(before);
      return after.verdict === before.verdict && after.evidenceType === before.evidenceType
        && after.evidenceRunId === before.evidenceRunId;
    }), NUM_RUNS);
  });

  it('4. branch-own commits', () => {
    const arb = worldArb.chain((w) => fc.tuple(fc.constant(w), fc.nat(), fc.nat()));
    fc.assert(fc.property(arb, ([w, sigPick, shaPick]) => {
      const sigs = signaturesOf(w, w.r).sort();
      const own = [w.r.sha, ...(w.r.branchShas ?? [])];
      const sig = sigs[sigPick % sigs.length];
      const causes = causeMap(w.causes);
      const old = causes.get(sig);
      const regression: Cause = {
        ...(old ?? makeCause('cause-own', 'code_regression', [sig], null)),
        kind: 'code_regression', firstBadSha: own[shaPick % own.length],
      };
      causes.set(sig, regression);
      return judge(w, causes).verdict !== 'not_yours';
    }), NUM_RUNS);
  });

  it('5. monotone safety', () => {
    const noiseSpec = fc.record({
      type: fc.constantFrom('main_with_own_sha' as const, 'own_branch' as const, 'other_repo_code' as const),
      minute: fc.nat({ max: THREE_DAYS_MIN }), shaPick: fc.nat(), sigs: fc.subarray([0, 1, 2, 3], { minLength: 1 }),
      passed: fc.boolean(), repo: fc.nat(), branch: fc.constantFrom(...BRANCHES),
    });
    const arb = worldArb.chain((w) => fc.tuple(fc.constant(w), fc.array(noiseSpec, { minLength: 1, maxLength: 6 })));
    fc.assert(fc.property(arb, ([w, noise]) => {
      const causes = causeMap(w.causes);
      if (judge(w, causes).verdict !== 'possibly_yours') return true;
      const r = w.r;
      const rSigs = signaturesOf(w, r).sort();
      const codeSigs = rSigs.filter((s) => { const k = causes.get(s)?.kind; return !k || !CLEARING.has(k); });
      const own = [r.sha, ...(r.branchShas ?? [])];
      const otherRepos = REPOS.filter((x) => x !== r.repo);
      const rMinute = (Date.parse(r.startedAt) - BASE) / 60_000;
      const runs = [...w.runs];
      const failures = [...w.failures];
      noise.forEach((n, i) => {
        const id = `noise-${i}`;
        const pool = n.type === 'other_repo_code' ? codeSigs : rSigs;
        if (pool.length === 0) return;
        const base: RunRecord = { ...r, id, idemKey: id, runId: String(9000 + i) };
        let run: RunRecord;
        if (n.type === 'main_with_own_sha') {
          run = { ...base, branch: 'main', sha: own[n.shaPick % own.length], branchShas: [], prNumber: null,
            prTarget: null, prOpenedAt: null, status: 'failed', startedAt: iso(rMinute + 1 + n.minute) };
        } else if (n.type === 'own_branch') {
          run = { ...base, sha: SHA_POOL[n.shaPick % 8], status: n.passed ? 'passed' : 'failed',
            startedAt: iso(n.minute) };
        } else {
          run = { ...base, repo: otherRepos[n.repo % otherRepos.length], branch: n.branch, sha: SHA_POOL[n.shaPick % 8],
            branchShas: [SHA_POOL[(n.shaPick + 1) % 8]], status: 'failed', startedAt: iso(n.minute) };
        }
        runs.push(run);
        if (run.status === 'failed') {
          for (const k of new Set(n.sigs.map((x) => x % pool.length))) {
            failures.push({ id: `${id}-f${k}`, runId: id, testName: null, errorLine: `error ${pool[k]}`,
              patternClass: 'compile', frames: [], excerpt: '', signatureHash: pool[k] });
          }
        }
      });
      return verdictFor(r, runs, failureMap(failures), causes).verdict === 'possibly_yours';
    }), NUM_RUNS);
  });

  it('the generator reaches both verdicts often enough for the properties to bite', () => {
    const counts = { not_yours: 0, possibly_yours: 0, passing: 0 };
    for (const w of fc.sample(worldArb, { numRuns: 1000, seed: 42 })) counts[judge(w).verdict] += 1;
    expect(counts.not_yours).toBeGreaterThan(100);
    expect(counts.possibly_yours).toBeGreaterThan(100);
    expect(counts.passing).toBe(0);
  });
});
