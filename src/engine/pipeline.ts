// processRun (design 3, steps 1-5): store the run and its failures, regroup, set kinds, decide issue actions and
// recompute verdicts. Pure apart from the Store: no clock, no randomness. Every id comes from the data (run ids,
// signature hashes) and every "now" is the newest event time, so replaying the same runs in the same order always
// writes the same rows, and replay() sorts its input, so any input order gives the same result.
import type {
  Cause, CauseAI, CauseState, ExtractedFailure, FailureRecord, IssueAction, RunRecord, Store, Verdict,
} from '../contracts';
import { rulesTitle } from '../ai/rulesOnlyCauseAi';
import { groupSignatures, signatureStats, type CauseGroup, type SignatureStats } from './group';
import { issueActionsFor } from './issueRules';
import { failingRunsOfCause, kindFor, sortRunsByEventTime, utcDayOf } from './kinds';
import { verdictFor } from './verdict';

/** Prefix of a cause id. The rest is the signature hash the cause started from, so ids need no counter. */
export const CAUSE_ID_PREFIX = 'c-';

export interface ProcessResult { causeIds: string[]; actions: IssueAction[]; verdicts: Verdict[] }

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function cmpTime(a: string, b: string): number {
  return Date.parse(a) - Date.parse(b) || cmp(a, b);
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

/** Failure ids are the run id plus the failure's place in the extract output, which is itself deterministic. */
export function failureRecordsFor(run: RunRecord, extracted: ExtractedFailure[]): FailureRecord[] {
  // A passed run has no failures, whatever a client sent: a verdict reads failures only from failed runs.
  if (run.status !== 'failed') return [];
  return extracted.map((e, i) => ({ ...e, frames: [...e.frames], id: `${run.id}#${i}`, runId: run.id }));
}

/**
 * Keeps cause ids stable as groups grow and merge: a group keeps the id of the oldest cause that already owns one
 * of its signatures, so a cause that absorbs another keeps its id (and its Jira issue). Only a group with no
 * existing cause gets a new id, made from its representative signature.
 */
function assignIds(groups: CauseGroup[], existing: Cause[]): { id: string; candidates: Cause[] }[] {
  const ownerOf = new Map<string, Cause>();
  for (const c of existing) for (const h of c.signatureHashes) if (!ownerOf.has(h)) ownerOf.set(h, c);
  const existingIds = new Set(existing.map((c) => c.id));
  const taken = new Set<string>();
  const free = (id: string): boolean => !taken.has(id) && !existingIds.has(id);
  return groups.map((g) => {
    const seen = new Set<string>();
    const candidates: Cause[] = [];
    for (const h of g.signatureHashes) {
      const c = ownerOf.get(h);
      if (c && !seen.has(c.id)) {
        seen.add(c.id);
        candidates.push(c);
      }
    }
    candidates.sort((a, b) => cmpTime(a.firstSeenAt, b.firstSeenAt) || cmp(a.id, b.id));
    let id = candidates.find((c) => !taken.has(c.id))?.id;
    if (id === undefined) {
      id = [g.representative, ...g.signatureHashes].map((h) => `${CAUSE_ID_PREFIX}${h}`).find(free);
    }
    if (id === undefined) {
      let n = 2;
      while (!free(`${CAUSE_ID_PREFIX}${g.representative}-${n}`)) n += 1;
      id = `${CAUSE_ID_PREFIX}${g.representative}-${n}`;
    }
    taken.add(id);
    return { id, candidates };
  });
}

/** Every field except the store-owned version and the write time, to tell a real change from a rewrite. */
function contentKey(c: Cause): string {
  return JSON.stringify({ ...c, version: 0, updatedAt: '' });
}

function stateFor(cause: Cause, actions: IssueAction[]): CauseState {
  if (cause.kind === 'code_regression' && cause.fixedSha !== null) return 'fixed';
  if (cause.kind === 'outside_outage') return actions.some((a) => a.type === 'banner') ? 'banner' : 'quiet';
  return 'open';
}

async function titleFor(
  ai: CauseAI, rep: SignatureStats, kind: Cause['kind'], repoCount: number, prev: Cause | undefined,
  signaturesChanged: boolean,
): Promise<{ title: string; source: 'ai' | 'rules' }> {
  // Design 5 cap: at most one nameCause per cause, asked again only when its set of signatures changes.
  if (!signaturesChanged && prev) {
    // A rules title costs nothing, so it follows the repo count; an AI title is kept as it was written.
    if (prev.titleSource === 'ai') return { title: prev.title, source: 'ai' };
    return { title: rulesTitle({ errorLine: rep.errorLine, repoCount }), source: 'rules' };
  }
  try {
    return await ai.nameCause({
      errorLine: rep.errorLine, frames: rep.frames, excerpts: rep.excerpts, patternClass: rep.patternClass,
      kind, repoCount,
    });
  } catch (err) {
    console.error('nameCause failed; using the rules title', err);
    return { title: rulesTitle({ errorLine: rep.errorLine, repoCount }), source: 'rules' };
  }
}

export async function processRun(
  store: Store, ai: CauseAI, run: RunRecord, extracted: ExtractedFailure[],
): Promise<ProcessResult> {
  const { inserted } = await store.insertRun(run);
  if (!inserted) return { causeIds: [], actions: [], verdicts: [] };
  const own = failureRecordsFor(run, extracted);
  if (own.length > 0) await store.insertFailures(own);

  const [runs, failures, existing] = await Promise.all([store.runs({}), store.failures({}), store.causes()]);
  const nowAt = runs.map((r) => r.startedAt).reduce((a, b) => (cmpTime(b, a) > 0 ? b : a), run.startedAt);
  const ownSignatures = new Set(own.map((f) => f.signatureHash));
  const runById = new Map(runs.map((r) => [r.id, r]));
  const failuresBySig = groupBy(failures.filter((f) => runById.has(f.runId)), (f) => f.signatureHash);
  const stats = new Map(signatureStats(failures, runs).map((s) => [s.signatureHash, s]));
  const existingById = new Map(existing.map((c) => [c.id, c]));

  const groups = (await groupSignatures(failures, runs, ai)).sort((a, b) =>
    cmpTime(stats.get(a.representative)?.firstSeenAt ?? '', stats.get(b.representative)?.firstSeenAt ?? '')
    || cmp(a.representative, b.representative));
  const assigned = assignIds(groups, existing);

  const live: Cause[] = [];
  const touched: { cause: Cause; actions: IssueAction[] }[] = [];
  const written = new Set<string>();
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const { id, candidates } = assigned[i];
    const prev = existingById.get(id);
    const rep = stats.get(g.representative) as SignatureStats;
    const causeFailures = g.signatureHashes.flatMap((h) => failuresBySig.get(h) ?? []);
    const failing = failingRunsOfCause(runs, causeFailures);
    const signaturesChanged = !prev || [...prev.signatureHashes].sort(cmp).join() !== g.signatureHashes.join();
    const isTouched = signaturesChanged || prev.state === 'banner'
      || g.signatureHashes.some((h) => ownSignatures.has(h)) || failing.some((r) => r.repo === run.repo);
    if (!isTouched) {
      live.push(prev);
      continue;
    }

    const repoCount = new Set(failing.map((r) => r.repo)).size;
    const draft: Cause = {
      id, kind: 'unsure', kindEvidence: '', title: '', titleSource: 'rules', state: 'open',
      // An absorbed cause's issue carries over, so a merge never files a second issue for one cause.
      jiraKey: prev?.jiraKey ?? candidates.find((c) => c.jiraKey !== null)?.jiraKey ?? null,
      firstSeenAt: failing[0]?.startedAt ?? rep.firstSeenAt, updatedAt: prev?.updatedAt ?? nowAt,
      firstBadSha: null, fixedSha: null, signatureHashes: [...g.signatureHashes],
      joins: g.joins.map((j) => ({ ...j })),
      failureCount: failing.length, repoCount, dayCount: new Set(failing.map((r) => utcDayOf(r.startedAt))).size,
      lastCommentEventAt: prev?.lastCommentEventAt ?? null, version: prev?.version ?? 0,
      // Sample outages are marked "Simulated for the demo" only when every run behind them was simulated.
      simulated: failing.length > 0 && failing.every((r) => r.simulated === true),
    };
    const k = kindFor(draft, runs, causeFailures);
    draft.kind = k.kind;
    draft.kindEvidence = k.evidence;
    draft.firstBadSha = k.firstBadSha;
    draft.fixedSha = k.fixedSha;
    const title = await titleFor(ai, rep, draft.kind, repoCount, prev, signaturesChanged);
    draft.title = title.title;
    draft.titleSource = title.source;
    const actions = issueActionsFor(draft, runs, causeFailures, draft.lastCommentEventAt);
    draft.state = stateFor(draft, actions);

    if (!prev || contentKey(prev) !== contentKey(draft)) {
      draft.updatedAt = nowAt;
      await store.upsertCause(draft);
      written.add(id);
    }
    live.push(draft);
    touched.push({ cause: draft, actions });
  }

  // A cause whose signatures all moved into an older cause stays as an empty, quiet row: the Store has no delete,
  // and removeSource drops it with the sample data. It no longer owns any signature, so nothing reads it.
  const claimed = new Set(assigned.map((a) => a.id));
  for (const c of existing) {
    if (claimed.has(c.id) || c.signatureHashes.length === 0) continue;
    await store.upsertCause({
      ...c, signatureHashes: [], joins: [], failureCount: 0, repoCount: 0, dayCount: 0, state: 'quiet',
      updatedAt: nowAt,
    });
    written.add(c.id);
  }

  touched.sort((a, b) => cmp(a.cause.id, b.cause.id));
  const verdicts = await recomputeVerdicts(store, run, runs, failures, live, touched.map((t) => t.cause), ownSignatures);
  return {
    causeIds: [...new Set([...touched.map((t) => t.cause.id), ...written])].sort(cmp),
    actions: touched.flatMap((t) => t.actions),
    verdicts,
  };
}

/**
 * Design 4.4: the verdict belongs to the latest run of a work item on a non-default branch. It is recomputed for
 * this run's work item and for every work item whose latest run failed with a signature of a cause that changed.
 */
async function recomputeVerdicts(
  store: Store, run: RunRecord, runs: RunRecord[], failures: FailureRecord[], live: Cause[], touched: Cause[],
  ownSignatures: Set<string>,
): Promise<Verdict[]> {
  const causeBySignature = new Map<string, Cause>();
  for (const c of live) for (const h of c.signatureHashes) causeBySignature.set(h, c);
  const failuresByRun = groupBy(failures, (f) => f.runId);
  const affected = new Set([...ownSignatures, ...touched.flatMap((c) => c.signatureHashes)]);

  const latest = new Map<string, RunRecord>();
  // The Store promises no order, so sort by event time: the last run per key is then the latest.
  for (const r of sortRunsByEventTime(runs)) {
    if (r.workItemKey !== null && r.branch !== r.defaultBranch) latest.set(r.workItemKey, r);
  }
  const verdicts: Verdict[] = [];
  for (const key of [...latest.keys()].sort(cmp)) {
    const r = latest.get(key) as RunRecord;
    const hit = key === run.workItemKey
      || (r.status === 'failed' && (failuresByRun.get(r.id) ?? []).some((f) => affected.has(f.signatureHash)));
    if (!hit) continue;
    const v = verdictFor(r, runs, failuresByRun, causeBySignature);
    await store.putVerdict(v);
    verdicts.push(v);
  }
  return verdicts;
}
