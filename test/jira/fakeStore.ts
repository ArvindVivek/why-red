// A minimal in-memory Store for the src/jira tests only. It implements just what the Jira writer reads and writes;
// the real memory store lives in src/store and is not used here.
import type { Cause, FailureRecord, RunRecord, Store } from '../../src/contracts';
import type { KitRuntime } from '../../src/kitAdapter';
import type { IssueFields } from '../../src/kit';

export type JiraState = 'none' | 'creating' | 'created' | 'failed';

export interface FakeStore extends Store {
  readonly states: Map<string, JiraState>;
  readonly commentLog: { causeId: string; throughEventAt: string; runCount: number }[];
  /** Makes the next setJiraKey call throw, like a crash between the Jira create and the store write. */
  failNextSetJiraKey(): void;
  add(opts: { causes?: Cause[]; runs?: RunRecord[]; failures?: FailureRecord[] }): FakeStore;
}

export function makeFakeStore(): FakeStore {
  const causes = new Map<string, Cause>();
  const runs = new Map<string, RunRecord>();
  const failures: FailureRecord[] = [];
  const states = new Map<string, JiraState>();
  const commentLog: FakeStore['commentLog'] = [];
  let crashNext = false;

  const store: FakeStore = {
    states,
    commentLog,
    failNextSetJiraKey() { crashNext = true; },
    add(opts) {
      for (const c of opts.causes ?? []) { causes.set(c.id, c); states.set(c.id, c.jiraKey ? 'created' : 'none'); }
      for (const r of opts.runs ?? []) runs.set(r.id, r);
      failures.push(...(opts.failures ?? []));
      return store;
    },
    async insertRun(r) {
      if (runs.has(r.id)) return { inserted: false };
      runs.set(r.id, r);
      return { inserted: true };
    },
    async insertFailures(f) { failures.push(...f); },
    async runs(filter) {
      const hashRunIds = filter.signatureHash
        ? new Set(failures.filter((f) => f.signatureHash === filter.signatureHash).map((f) => f.runId)) : null;
      return [...runs.values()].filter((r) =>
        (!filter.repo || r.repo === filter.repo) && (!filter.branch || r.branch === filter.branch)
        && (!filter.workItemKey || r.workItemKey === filter.workItemKey)
        && (!hashRunIds || hashRunIds.has(r.id)) && (!filter.since || r.startedAt >= filter.since));
    },
    async failures(filter) {
      const cause = filter.causeId ? causes.get(filter.causeId) : undefined;
      return failures.filter((f) =>
        (!filter.runId || f.runId === filter.runId) && (!filter.signatureHash || f.signatureHash === filter.signatureHash)
        && (!filter.causeId || (cause?.signatureHashes.includes(f.signatureHash) ?? false)));
    },
    async causeBySignature(hash) {
      return [...causes.values()].find((c) => c.signatureHashes.includes(hash)) ?? null;
    },
    async causes(filter) {
      return [...causes.values()].filter((c) => !filter?.state || c.state === filter.state);
    },
    async upsertCause(c) { causes.set(c.id, { ...c, version: (causes.get(c.id)?.version ?? 0) + 1 }); },
    async claimJiraCreate(causeId) {
      // Atomic like the SQL UPDATE ... WHERE jira_state IN ('none','failed'): no await between check and set.
      const s = states.get(causeId) ?? 'none';
      if (s !== 'none' && s !== 'failed') return false;
      states.set(causeId, 'creating');
      return true;
    },
    async setJiraKey(causeId, key, state) {
      if (crashNext) { crashNext = false; throw new Error('store crashed'); }
      states.set(causeId, state);
      const c = causes.get(causeId);
      if (c) causes.set(causeId, { ...c, jiraKey: key });
    },
    async putVerdict() { /* unused here */ },
    async latestVerdict() { return null; },
    async logComment(causeId, throughEventAt, runCount) {
      commentLog.push({ causeId, throughEventAt, runCount });
      const c = causes.get(causeId);
      if (c) causes.set(causeId, { ...c, lastCommentEventAt: throughEventAt });
    },
    async markGraphSynced() { /* unused here */ },
    async resetGraphSync() { /* unused here */ },
    async removeSource() { return 0; },
    async setPrOpenedAt() { return 0; },
  };
  return store;
}

/**
 * A fake kit that behaves like the real ensure*: one object per external key, however many calls and however
 * they interleave. `issueCalls` and `commentCalls` count every call, including the ones that adopt.
 */
export function makeFakeKit() {
  const issues = new Map<string, { id: string; key: string; fields: IssueFields; tag?: string | null }>();
  // Like the kit: an object is recorded under the seed tag current when it was made, and ensureComment finds its
  // parent only under the current tag, so a comment made outside the tag cannot reach a seeded issue.
  let currentTag: string | null = null;
  const comments = new Map<string, { id: string; parent: string; body: string }>();
  const seedTags: string[] = [];
  const kitState = {
    issues, comments, seedTags, issueCalls: 0, commentCalls: 0,
    failIssue: false, failComment: false,
  };
  const runtime: Partial<KitRuntime> = {
    async ensureIssue(externalKey, fields) {
      kitState.issueCalls += 1;
      await Promise.resolve(); // let a concurrent caller interleave
      if (kitState.failIssue) throw new Error('jira is down');
      let found = issues.get(externalKey);
      if (!found) {
        const n = issues.size + 1;
        // Like Jira: a numeric id and a separate key, so a test can tell which one the app kept.
        found = { id: `100${n}`, key: `SHOP-${n}`, fields, tag: currentTag };
        issues.set(externalKey, found);
      }
      return { id: found.id, key: found.key };
    },
    async ensureComment(externalKey, parentExternalKey, body) {
      kitState.commentCalls += 1;
      await Promise.resolve();
      if (kitState.failComment) throw new Error('jira is down');
      const parent = issues.get(parentExternalKey);
      if (!parent || (parent.tag ?? null) !== currentTag) throw new Error(`no parent ${parentExternalKey}`);
      let found = comments.get(externalKey);
      if (!found) {
        found = { id: `c${comments.size + 1}`, parent: parentExternalKey, body };
        comments.set(externalKey, found);
      }
      return found.id;
    },
    async withSeedTag(tag, fn) {
      seedTags.push(tag);
      const before = currentTag;
      currentTag = tag;
      try { return await fn(); } finally { currentTag = before; }
    },
  };
  return { runtime, kitState };
}

export function mkCause(over: Partial<Cause> = {}): Cause {
  return {
    id: 'c1', kind: 'code_regression', kindEvidence: 'Started on main at commit abc1234; main passed at 0000000 just before',
    title: 'Cannot find module left-pad', titleSource: 'rules', state: 'open', jiraKey: null,
    firstSeenAt: '2026-01-05T10:00:00.000Z', updatedAt: '2026-01-05T10:00:00.000Z', firstBadSha: 'abc1234def',
    fixedSha: null, signatureHashes: ['sig1'], joins: [], failureCount: 0, repoCount: 1, dayCount: 1,
    lastCommentEventAt: null, version: 1, simulated: false, ...over,
  };
}

export function mkRun(id: string, startedAt: string, over: Partial<RunRecord> = {}): RunRecord {
  return {
    ci: 'github', repo: 'shop-api', branch: 'main', defaultBranch: 'main', sha: `sha-${id}000000`, job: 'test',
    attempt: 1, runId: id, runUrl: `https://ci.example/run/${id}`, status: 'failed', startedAt,
    id: `run-${id}`, idemKey: `idem-${id}`, workItemKey: null, source: 'live', receivedAt: startedAt, ...over,
  };
}

export function mkFailure(runId: string, over: Partial<FailureRecord> = {}): FailureRecord {
  return {
    id: `f-${runId}`, runId: `run-${runId}`, testName: null, errorLine: 'Error: Cannot find module left-pad',
    patternClass: 'dependency', frames: [], excerpt: '', signatureHash: 'sig1', ...over,
  };
}
