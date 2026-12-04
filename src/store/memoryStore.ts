// In-memory Store (design 3): the tests, the offline eval and the on-site re-score run on it. It follows the same
// contract as sqlStore.ts (test/store/storeContract.ts runs against both). Every read returns copies, so a caller
// can never change stored rows without going through a Store method, exactly as with SQL.
import type { Cause, FailureRecord, RunRecord, RunSource, Store, Verdict } from '../contracts';

type JiraState = 'none' | 'creating' | 'created' | 'failed';

interface CauseRow { cause: Cause; jiraState: JiraState; graphSyncedVersion: number }
interface CommentRow { causeId: string; throughEventAt: string; runCount: number }

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function byEventTime(a: RunRecord, b: RunRecord): number {
  return Date.parse(a.startedAt) - Date.parse(b.startedAt) || cmp(a.runId, b.runId) || cmp(a.id, b.id);
}

function laterOf(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

export interface MemoryStore extends Store {
  /** Every verdict row, one per run (a test and eval helper; the SQL store has no such read). */
  allVerdicts(): Promise<Verdict[]>;
  /** Comment log rows in insertion order (a test helper). */
  commentLog(): Promise<CommentRow[]>;
}

export function memoryStore(): MemoryStore {
  const runs = new Map<string, RunRecord>();
  const idemKeys = new Set<string>();
  const failures = new Map<string, FailureRecord>();
  const causes = new Map<string, CauseRow>();
  const verdicts = new Map<string, Verdict>();
  const comments: CommentRow[] = [];

  const causeOfSignature = (hash: string): CauseRow | undefined =>
    [...causes.values()]
      .filter((row) => row.cause.signatureHashes.includes(hash))
      .sort((a, b) => cmp(a.cause.id, b.cause.id))[0];

  const bump = (row: CauseRow): void => {
    row.cause.version += 1;
  };

  return {
    async insertRun(r) {
      // No await before the check, so two concurrent inserts of one key can never both pass it.
      if (idemKeys.has(r.idemKey)) return { inserted: false };
      idemKeys.add(r.idemKey);
      runs.set(r.id, structuredClone(r));
      return { inserted: true };
    },

    async insertFailures(list) {
      for (const f of list) failures.set(f.id, structuredClone(f));
    },

    async runs(filter) {
      let ids: Set<string> | null = null;
      if (filter.signatureHash !== undefined) {
        const hash = filter.signatureHash;
        ids = new Set([...failures.values()].filter((f) => f.signatureHash === hash).map((f) => f.runId));
      }
      const since = filter.since === undefined ? null : Date.parse(filter.since);
      return [...runs.values()]
        .filter((r) => (filter.repo === undefined || r.repo === filter.repo)
          && (filter.branch === undefined || r.branch === filter.branch)
          && (filter.workItemKey === undefined || r.workItemKey === filter.workItemKey)
          && (ids === null || ids.has(r.id))
          && (since === null || Date.parse(r.startedAt) >= since))
        .sort(byEventTime)
        .map((r) => structuredClone(r));
    },

    async failures(filter) {
      let hashes: Set<string> | null = null;
      if (filter.causeId !== undefined) hashes = new Set(causes.get(filter.causeId)?.cause.signatureHashes ?? []);
      return [...failures.values()]
        .filter((f) => (filter.runId === undefined || f.runId === filter.runId)
          && (filter.signatureHash === undefined || f.signatureHash === filter.signatureHash)
          && (hashes === null || hashes.has(f.signatureHash)))
        .sort((a, b) => cmp(a.runId, b.runId) || cmp(a.id, b.id))
        .map((f) => structuredClone(f));
    },

    async causeBySignature(hash) {
      const row = causeOfSignature(hash);
      return row ? structuredClone(row.cause) : null;
    },

    async causes(filter) {
      return [...causes.values()]
        .filter((row) => (filter?.state === undefined || row.cause.state === filter.state)
          && (filter?.staleGraph !== true || row.cause.version > row.graphSyncedVersion))
        .sort((a, b) => cmp(a.cause.id, b.cause.id))
        .map((row) => structuredClone(row.cause));
    },

    async upsertCause(c) {
      const row = causes.get(c.id);
      if (!row) {
        causes.set(c.id, { cause: { ...structuredClone(c), version: 1 }, jiraState: 'none', graphSyncedVersion: 0 });
        return;
      }
      // The Jira key and the comment mark have their own writers (setJiraKey, logComment). A cause read before
      // they ran must not wipe them when it is written back.
      row.cause = {
        ...structuredClone(c),
        jiraKey: row.cause.jiraKey ?? c.jiraKey,
        lastCommentEventAt: laterOf(row.cause.lastCommentEventAt, c.lastCommentEventAt),
        version: row.cause.version + 1,
      };
    },

    async claimJiraCreate(causeId) {
      const row = causes.get(causeId);
      // Same guard as the SQL UPDATE (design 3.3): only from 'none' or 'failed', so one caller wins.
      if (!row || (row.jiraState !== 'none' && row.jiraState !== 'failed')) return false;
      row.jiraState = 'creating';
      return true;
    },

    async setJiraKey(causeId, key, state) {
      const row = causes.get(causeId);
      if (!row) return;
      row.jiraState = state;
      row.cause.jiraKey = state === 'created' ? key : null;
      bump(row); // the graph Document shows the issue link, so it needs a new version
    },

    async putVerdict(v) {
      verdicts.set(v.runId, structuredClone(v));
    },

    async latestVerdict(workItemKey) {
      // The verdict of the work item's latest run; computedAt breaks ties for runs this store does not hold.
      const list = [...verdicts.values()].filter((v) => v.workItemKey === workItemKey);
      list.sort((a, b) => {
        const ra = runs.get(a.runId);
        const rb = runs.get(b.runId);
        const byRun = ra && rb ? byEventTime(ra, rb) : 0;
        return byRun || Date.parse(a.computedAt) - Date.parse(b.computedAt) || cmp(a.runId, b.runId);
      });
      const last = list[list.length - 1];
      return last ? structuredClone(last) : null;
    },

    async logComment(causeId, throughEventAt, runCount) {
      comments.push({ causeId, throughEventAt, runCount });
      const row = causes.get(causeId);
      if (row) row.cause.lastCommentEventAt = laterOf(row.cause.lastCommentEventAt, throughEventAt);
    },

    async markGraphSynced(causeId, version) {
      const row = causes.get(causeId);
      if (row) row.graphSyncedVersion = Math.max(row.graphSyncedVersion, version);
    },

    async resetGraphSync() {
      for (const row of causes.values()) row.graphSyncedVersion = 0;
    },

    async removeSource(source: RunSource, alsoRunIds: string[] = []) {
      const also = new Set(alsoRunIds);
      const gone = [...runs.values()].filter((r) => r.source === source || also.has(r.id));
      const goneIds = new Set(gone.map((r) => r.id));
      for (const r of gone) {
        runs.delete(r.id);
        idemKeys.delete(r.idemKey);
        verdicts.delete(r.id);
      }
      // Also failures whose run is gone (left by an older processRun that adopted a removed run), as sqlStore does.
      for (const f of [...failures.values()]) if (goneIds.has(f.runId) || !runs.has(f.runId)) failures.delete(f.id);
      const liveHashes = new Set([...failures.values()].map((f) => f.signatureHash));
      for (const row of [...causes.values()]) {
        if (!row.cause.signatureHashes.some((h) => liveHashes.has(h))) causes.delete(row.cause.id);
      }
      return gone.length;
    },

    async setPrOpenedAt(repo, prNumber, openedAt) {
      let changed = 0;
      for (const r of runs.values()) {
        if (r.repo === repo && r.prNumber === prNumber && (r.prOpenedAt ?? null) === null) {
          r.prOpenedAt = openedAt;
          changed += 1;
        }
      }
      return changed;
    },

    async allVerdicts() {
      return [...verdicts.values()].sort((a, b) => cmp(a.runId, b.runId)).map((v) => structuredClone(v));
    },

    async commentLog() {
      return comments.map((c) => ({ ...c }));
    },
  };
}
