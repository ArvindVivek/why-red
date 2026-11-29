// The verdict rule (design 4.4). "Not your change" is said only with proof: for every failing signature of R,
// a run E that failed with exactly that signature somewhere R's branch-only commits cannot be. Anything less
// is "Possibly yours". Pure and order-free: every choice below sorts with explicit tie-breaks.
import type { Cause, CauseKind, EvidenceType, FailureRecord, RunRecord, Verdict } from '../contracts';
import { HEX_MIN_LEN } from './constants';
import { nextStepFor, nextStepWithoutCause, type NextStepContext } from './nextStep';

// Display priority, strongest proof first (design 4.4 table order).
const PRIORITY: readonly EvidenceType[] = ['main_before_pr', 'main_before_run', 'other_branch', 'other_repo'];
// Only machine and network kinds may clear across repos: the same error line in code can have other reasons.
const CROSS_REPO_KINDS: ReadonlySet<CauseKind> = new Set<CauseKind>(['environment_change', 'outside_outage']);

interface Evidence { type: EvidenceType; run: RunRecord; signature: string }

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function ms(iso: string): number {
  return Date.parse(iso);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Zero-padded 24-hour UTC time of an ISO timestamp. */
export function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

/** Full shas compare equal; a short sha (HEX_MIN_LEN or more) equals any sha it is a prefix of. */
export function sameSha(a: string, b: string): boolean {
  if (a === b) return true;
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x.length < HEX_MIN_LEN || y.length < HEX_MIN_LEN) return false;
  return x.startsWith(y) || y.startsWith(x);
}

function byStartThenId(a: RunRecord, b: RunRecord): number {
  return ms(a.startedAt) - ms(b.startedAt) || cmp(a.id, b.id);
}

function byStartRunIdId(a: RunRecord, b: RunRecord): number {
  return ms(a.startedAt) - ms(b.startedAt) || cmp(a.runId, b.runId) || cmp(a.id, b.id);
}

function compareEvidence(a: Evidence, b: Evidence): number {
  return PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type) || byStartThenId(a.run, b.run)
    || cmp(a.signature, b.signature);
}

function failuresOf(run: RunRecord, failuresByRun: Map<string, FailureRecord[]>): FailureRecord[] {
  return run.status === 'failed' ? failuresByRun.get(run.id) ?? [] : [];
}

function signaturesOf(run: RunRecord, failuresByRun: Map<string, FailureRecord[]>): string[] {
  return [...new Set(failuresOf(run, failuresByRun).map((f) => f.signatureHash))].sort(cmp);
}

function onDefault(run: RunRecord): boolean {
  return run.branch === run.defaultBranch;
}

/** R's own commits: its head plus every branch-only sha. */
function ownShas(r: RunRecord): string[] {
  return [r.sha, ...(r.branchShas ?? [])];
}

function containsSha(shas: string[], sha: string): boolean {
  return shas.some((s) => sameSha(s, sha));
}

function disjoint(a: string[], b: string[]): boolean {
  return !a.some((s) => containsSha(b, s));
}

/** The strongest evidence type E meets for R, or null. The caller has checked E failed with the signature. */
function evidenceType(r: RunRecord, e: RunRecord, cause: Cause | undefined): EvidenceType | null {
  if (e.id === r.id || e.status !== 'failed') return null;
  if (e.repo === r.repo && e.branch === r.branch) return null;
  if (containsSha(ownShas(r), e.sha)) return null;
  const rShas = r.branchShas ?? [];
  const eShas = e.branchShas ?? [];
  const notAfterR = ms(e.startedAt) <= ms(r.startedAt);
  if (e.repo === r.repo) {
    if (onDefault(e)) {
      if (r.prOpenedAt && ms(e.startedAt) < ms(r.prOpenedAt)) return 'main_before_pr';
      // Main runs at or before R ran on commits that predate R's branch-only commits reaching main.
      if (notAfterR && rShas.length > 0) return 'main_before_run';
      return null;
    }
    const targetsDefault = e.prTarget === e.defaultBranch || e.prNumber == null;
    if (targetsDefault && rShas.length > 0 && eShas.length > 0 && notAfterR && disjoint(ownShas(r), eShas)) {
      return 'other_branch';
    }
    return null;
  }
  return cause && CROSS_REPO_KINDS.has(cause.kind) ? 'other_repo' : null;
}

function bestEvidenceFor(
  r: RunRecord,
  signature: string,
  candidates: RunRecord[],
  failuresByRun: Map<string, FailureRecord[]>,
  cause: Cause | undefined,
): { best: Evidence; otherRepos: number } | null {
  // A regression that started on one of R's own commits is R's change, whatever else failed the same way.
  if (cause?.kind === 'code_regression' && cause.firstBadSha && containsSha(ownShas(r), cause.firstBadSha)) {
    return null;
  }
  let best: Evidence | null = null;
  const otherRepos = new Set<string>();
  for (const e of candidates) {
    // Exactly this signature: a cause's other signatures never count, however they were joined.
    if (!failuresOf(e, failuresByRun).some((f) => f.signatureHash === signature)) continue;
    const type = evidenceType(r, e, cause);
    if (!type) continue;
    if (type === 'other_repo') otherRepos.add(e.repo);
    const found: Evidence = { type, run: e, signature };
    if (!best || compareEvidence(found, best) < 0) best = found;
  }
  return best ? { best, otherRepos: otherRepos.size } : null;
}

function evidenceText(ev: Evidence, otherRepos: number): string {
  const { run: e } = ev;
  const at = hhmm(e.startedAt);
  switch (ev.type) {
    case 'main_before_pr':
      return `Also failed on main at ${at} (run ${e.runId}), before your PR was opened.`;
    case 'main_before_run':
      return `Also failed on main at ${at} (run ${e.runId}), on a commit that does not include your branch's changes.`;
    case 'other_branch': {
      const where = e.prNumber != null ? `PR #${e.prNumber}` : e.branch;
      return `Also failed on another branch at ${at} (${where}, run ${e.runId}) that shares none of your commits.`;
    }
    case 'other_repo': {
      const repos = otherRepos === 1 ? '1 other repo' : `${otherRepos} other repos`;
      return `The same failure hit ${repos} since ${at} (for example ${e.repo} run ${e.runId}). `
        + 'Your change is not in those repos.';
    }
  }
}

function errorLineOf(run: RunRecord, signature: string, failuresByRun: Map<string, FailureRecord[]>): string {
  const matches = failuresOf(run, failuresByRun).filter((f) => f.signatureHash === signature);
  return matches.sort((a, b) => cmp(a.id, b.id))[0]?.errorLine ?? '';
}

function latestStart(all: RunRecord[]): string {
  return all.map((r) => r.startedAt).reduce((a, b) => (ms(b) > ms(a) || (ms(b) === ms(a) && b > a) ? b : a));
}

export function verdictFor(
  run: RunRecord,
  runs: RunRecord[],
  failuresByRun: Map<string, FailureRecord[]>,
  causeBySignature: Map<string, Cause>,
): Verdict {
  const r = run;
  const others = runs.filter((e) => e.id !== r.id);
  const all = [r, ...others];
  const base = { runId: r.id, workItemKey: r.workItemKey ?? '', computedAt: latestStart(all) };

  if (r.status === 'passed') {
    return {
      ...base, verdict: 'passing', evidenceType: null, evidenceRunId: null,
      evidenceText: `Latest run ${r.runId} passed at ${hhmm(r.startedAt)}.`, nextStep: '', causeIds: [],
    };
  }

  const signatures = signaturesOf(r, failuresByRun);
  const causeIds = [...new Set(signatures.flatMap((s) => causeBySignature.get(s)?.id ?? []))].sort(cmp);
  const explained = new Map<string, { best: Evidence; otherRepos: number }>();
  for (const s of signatures) {
    const found = bestEvidenceFor(r, s, others, failuresByRun, causeBySignature.get(s));
    if (found) explained.set(s, found);
  }

  if (signatures.length > 0 && explained.size === signatures.length) {
    const shown = [...explained.values()].sort((a, b) => compareEvidence(a.best, b.best))[0];
    const { signature } = shown.best;
    const ctx: NextStepContext = {
      sha7: r.sha.slice(0, 7), errorLine: errorLineOf(r, signature, failuresByRun), passedSameSha: false,
    };
    const v = { verdict: 'not_yours' } as const;
    const cause = causeBySignature.get(signature);
    return {
      ...base, ...v, evidenceType: shown.best.type, evidenceRunId: shown.best.run.id,
      evidenceText: evidenceText(shown.best, shown.otherRepos),
      nextStep: cause ? nextStepFor(v, cause, ctx) : nextStepWithoutCause(v, ctx),
      causeIds,
    };
  }

  // The earliest failed run on R's branch that shows a signature nothing else explains.
  const unexplained = signatures.filter((s) => !explained.has(s));
  const first = all
    .filter((e) => e.repo === r.repo && e.branch === r.branch && e.status === 'failed')
    .filter((e) => signaturesOf(e, failuresByRun).some((s) => unexplained.includes(s)))
    .sort(byStartRunIdId)[0] ?? r;
  const firstSignature = signaturesOf(first, failuresByRun).find((s) => unexplained.includes(s));
  const k = explained.size;
  const n = signatures.length;
  const suffix = k > 0 && k < n ? ` ${k} of ${n} failures also happened on main.` : '';
  const ctx: NextStepContext = {
    sha7: first.sha.slice(0, 7),
    errorLine: firstSignature ? errorLineOf(first, firstSignature, failuresByRun) : '',
    passedSameSha: all.some((e) => e.status === 'passed' && e.repo === first.repo && e.job === first.job
      && sameSha(e.sha, first.sha)),
  };
  const v = { verdict: 'possibly_yours' } as const;
  const cause = firstSignature ? causeBySignature.get(firstSignature) : undefined;
  return {
    ...base, ...v, evidenceType: null, evidenceRunId: null,
    evidenceText: `First failed on your commit ${ctx.sha7} at ${hhmm(first.startedAt)}. `
      + `Not seen anywhere your change can't be.${suffix}`,
    nextStep: cause ? nextStepFor(v, cause, ctx) : nextStepWithoutCause(v, ctx),
    causeIds,
  };
}
