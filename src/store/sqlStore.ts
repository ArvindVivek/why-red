// The Forge SQL Store (design 3.2). Same contract as memoryStore.ts: test/store/storeContract.ts runs against both,
// and test/store/sqlStore.test.ts runs this file's exact SQL (and migrations.ts) on node:sqlite. Every statement is
// written in the subset TiDB and SQLite share (see migrations.ts): no INSERT IGNORE, no ON DUPLICATE KEY, no
// GREATEST. An upsert is "UPDATE, and INSERT when nothing matched", retried once as an UPDATE on a duplicate key.
//
// Beyond the Store interface this file owns three writes the app needs:
//   - removeLiveBefore: the 30-day retention of live runs (src/jobs/retention.ts);
//   - hasRun: lets the processRun job adopt the run the web trigger already stored;
//   - sqlCounter: the atomic counter behind the AI caps and the ingest rate limit (STATUS finding 4).
import type { Cause, CauseState, FailureRecord, PatternClass, RunRecord, RunSource, Store, Verdict } from '../contracts';
import type { CapCounter } from '../ai/caps';

type SqlParam = string | number | null;

export interface SqlStatement {
  bindParams(...params: SqlParam[]): SqlStatement;
  execute(): Promise<{ rows: unknown }>;
}

/** The part of @forge/sql's `sql` this store uses. Tests pass an adapter over node:sqlite. */
export interface SqlClient {
  prepare(query: string): SqlStatement;
}

export interface SqlStoreDeps {
  /** Default: the real @forge/sql client, loaded on first use so tests and the engine never load Forge. */
  sql?: SqlClient;
  /** Wall clock in ms, for the claim time and the comment log. Default Date.now. */
  now?: () => number;
  newId?: () => string;
}

export interface SqlStore extends Store {
  /** Deletes `live` runs that started before `beforeIso`, with their failures and verdicts. Causes stay. */
  removeLiveBefore(beforeIso: string): Promise<number>;
  /** Deletes counter rows whose window is over. */
  removeExpiredCounters(): Promise<number>;
  hasRun(id: string): Promise<boolean>;
}

/**
 * A claim older than this is a worker that died between the claim and setJiraKey (STATUS finding 3), so another
 * run may take it over. A kit job step is killed at 300 s (kit contract C10), so a claim this old cannot belong to
 * a worker that is still running; the kit's ensureIssue is keyed by the cause, so the retry adopts an issue the
 * dead worker had already recorded.
 */
export const JIRA_CLAIM_STALE_MS = 10 * 60_000;

/** IN lists are split so no statement grows past a few kilobytes of parameters. */
const IN_CHUNK = 100;

export function toIso(value: string): string {
  return new Date(value).toISOString();
}

function isoOrNull(value: string | null | undefined): string | null {
  return value === null || value === undefined ? null : toIso(value);
}

export function isDuplicateKey(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; errno?: unknown; message?: unknown; context?: { debug?: { code?: unknown; errno?: unknown } } };
  if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062) return true;
  // Forge SQL throws code SQL_EXECUTION_ERROR with message "Unknown SQL execution error"; the database's own code
  // sits in context.debug (seen live 2026-12-04: { code: 'ER_DUP_ENTRY', errno: 1062 }).
  const debug = e.context?.debug;
  if (debug && (debug.code === 'ER_DUP_ENTRY' || debug.errno === 1062)) return true;
  return typeof e.message === 'string' && /duplicate entry|ER_DUP_ENTRY|\b1062\b/i.test(e.message);
}

function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(', ');
}

function chunks<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += IN_CHUNK) out.push(list.slice(i, i + IN_CHUNK));
  return out;
}

type Row = Record<string, unknown>;

const str = (v: unknown): string => String(v);
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const num = (v: unknown): number => Number(v);
const json = <T>(v: unknown): T => JSON.parse(String(v)) as T;

const RUN_COLUMNS = 'id, idem_key, ci, repo, branch, default_branch, sha, branch_shas_json, pr_number, pr_target, '
  + 'pr_state, pr_opened_at, job, attempt, run_id, run_url, runner_image, status, started_at, received_at, '
  + 'work_item_key, source, simulated';

function runParams(r: RunRecord): SqlParam[] {
  return [
    r.id, r.idemKey, r.ci, r.repo, r.branch, r.defaultBranch, r.sha, JSON.stringify(r.branchShas ?? []),
    r.prNumber ?? null, r.prTarget ?? null, r.prState ?? null, isoOrNull(r.prOpenedAt), r.job, r.attempt, r.runId,
    r.runUrl, r.runnerImage ?? null, r.status, toIso(r.startedAt), toIso(r.receivedAt), r.workItemKey, r.source,
    r.simulated === true ? 1 : 0,
  ];
}

function runOf(row: Row): RunRecord {
  return {
    id: str(row.id), idemKey: str(row.idem_key), ci: str(row.ci) as RunRecord['ci'], repo: str(row.repo),
    branch: str(row.branch), defaultBranch: str(row.default_branch), sha: str(row.sha),
    branchShas: json<string[]>(row.branch_shas_json ?? '[]'),
    prNumber: row.pr_number === null || row.pr_number === undefined ? null : num(row.pr_number),
    prTarget: strOrNull(row.pr_target), prState: strOrNull(row.pr_state) as RunRecord['prState'],
    prOpenedAt: strOrNull(row.pr_opened_at), job: str(row.job), attempt: num(row.attempt), runId: str(row.run_id),
    runUrl: str(row.run_url), runnerImage: strOrNull(row.runner_image), status: str(row.status) as RunRecord['status'],
    startedAt: str(row.started_at), receivedAt: str(row.received_at), workItemKey: strOrNull(row.work_item_key),
    source: str(row.source) as RunSource, simulated: num(row.simulated) === 1,
  };
}

const FAILURE_COLUMNS = 'id, run_id, test_name, signature_hash, error_line, pattern_class, frames_json, excerpt';

function failureOf(row: Row): FailureRecord {
  return {
    id: str(row.id), runId: str(row.run_id), testName: strOrNull(row.test_name), signatureHash: str(row.signature_hash),
    errorLine: str(row.error_line), patternClass: str(row.pattern_class) as PatternClass,
    frames: json<string[]>(row.frames_json), excerpt: str(row.excerpt),
  };
}

const CAUSE_COLUMNS = 'id, kind, kind_evidence, title, title_source, state, jira_key, first_seen_at, updated_at, '
  + 'first_bad_sha, fixed_sha, signature_hashes_json, joins_json, failure_count, repo_count, day_count, '
  + 'last_comment_event_at, version, simulated';

function causeOf(row: Row): Cause {
  return {
    id: str(row.id), kind: str(row.kind) as Cause['kind'], kindEvidence: str(row.kind_evidence), title: str(row.title),
    titleSource: str(row.title_source) as Cause['titleSource'], state: str(row.state) as CauseState,
    jiraKey: strOrNull(row.jira_key), firstSeenAt: str(row.first_seen_at), updatedAt: str(row.updated_at),
    firstBadSha: strOrNull(row.first_bad_sha), fixedSha: strOrNull(row.fixed_sha),
    signatureHashes: json<string[]>(row.signature_hashes_json), joins: json<Cause['joins']>(row.joins_json),
    failureCount: num(row.failure_count), repoCount: num(row.repo_count), dayCount: num(row.day_count),
    lastCommentEventAt: strOrNull(row.last_comment_event_at), version: num(row.version),
    simulated: num(row.simulated) === 1,
  };
}

const VERDICT_COLUMNS = 'run_id, work_item_key, verdict, evidence_type, evidence_run_id, evidence_text, next_step, '
  + 'cause_ids_json, computed_at';

function verdictOf(row: Row): Verdict {
  return {
    runId: str(row.run_id), workItemKey: str(row.work_item_key), verdict: str(row.verdict) as Verdict['verdict'],
    evidenceType: strOrNull(row.evidence_type) as Verdict['evidenceType'], evidenceRunId: strOrNull(row.evidence_run_id),
    evidenceText: str(row.evidence_text), nextStep: str(row.next_step), causeIds: json<string[]>(row.cause_ids_json),
    computedAt: str(row.computed_at),
  };
}

/** Sets a time column to the later of itself and `?` (both bound to the same value). A NULL value never wins. */
const LATER = (col: string): string => `${col} = CASE WHEN ${col} IS NULL OR ${col} < ? THEN ? ELSE ${col} END`;

/** Lazily binds the real @forge/sql client. */
function forgeSql(): () => Promise<SqlClient> {
  let client: SqlClient | null = null;
  return async () => {
    if (!client) client = (await import('@forge/sql')).sql as unknown as SqlClient;
    return client;
  };
}

function db(deps: SqlStoreDeps) {
  const getClient = deps.sql ? async () => deps.sql as SqlClient : forgeSql();
  const run = async (query: string, params: SqlParam[]): Promise<unknown> => {
    try {
      return (await (await getClient()).prepare(query).bindParams(...params).execute()).rows;
    } catch (e) {
      // The kit logs only a ForgeSQLError's code; the statement and the database's message say what went wrong.
      // Expected duplicate keys stay quiet. Parameters are never logged.
      if (!isDuplicateKey(e)) {
        const ctx = (e as { context?: unknown }).context;
        console.error(`[sc.sql] failed: ${query.slice(0, 120)} :: ${(e instanceof Error ? e.message : String(e)).slice(0, 400)}`
          + ` :: ${JSON.stringify(ctx ?? null).slice(0, 600)}`);
      }
      throw e;
    }
  };
  return {
    async select(query: string, params: SqlParam[] = []): Promise<Row[]> {
      const rows = await run(query, params);
      return Array.isArray(rows) ? (rows as Row[]) : [];
    },
    async exec(query: string, params: SqlParam[] = []): Promise<number> {
      const rows = (await run(query, params)) as { affectedRows?: unknown } | undefined;
      return typeof rows?.affectedRows === 'number' ? rows.affectedRows : 0;
    },
  };
}

type Db = ReturnType<typeof db>;

/** UPDATE; when it matched nothing, INSERT; when a concurrent INSERT won, UPDATE once more. */
async function upsert(d: Db, update: [string, SqlParam[]], insert: [string, SqlParam[]]): Promise<'updated' | 'inserted'> {
  if ((await d.exec(...update)) > 0) return 'updated';
  try {
    await d.exec(...insert);
    return 'inserted';
  } catch (e) {
    if (!isDuplicateKey(e)) throw e;
    await d.exec(...update);
    return 'updated';
  }
}

export function sqlStore(deps: SqlStoreDeps = {}): SqlStore {
  const d = db(deps);
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? (() => crypto.randomUUID());

  async function deleteRunsWhere(where: string, params: SqlParam[]): Promise<number> {
    await d.exec(`DELETE FROM sc_failure WHERE run_id IN (SELECT id FROM sc_run WHERE ${where})`, params);
    await d.exec(`DELETE FROM sc_verdict WHERE run_id IN (SELECT id FROM sc_run WHERE ${where})`, params);
    return d.exec(`DELETE FROM sc_run WHERE ${where}`, params);
  }

  async function writeSignatureIndex(causeId: string, hashes: string[]): Promise<void> {
    // The cause's old rows and any other cause's rows for these hashes go in one statement for the first chunk.
    const [first = [], ...rest] = chunks(hashes);
    await d.exec(first.length === 0 ? 'DELETE FROM sc_cause_signature WHERE cause_id = ?'
      : `DELETE FROM sc_cause_signature WHERE cause_id = ? OR signature_hash IN (${placeholders(first.length)})`, [causeId, ...first]);
    for (const part of rest) {
      await d.exec(`DELETE FROM sc_cause_signature WHERE signature_hash IN (${placeholders(part.length)})`, part);
    }
    // Forge SQL is metered per statement, and the deletes above leave no row for these hashes, so one multi-row
    // INSERT per chunk replaces an UPDATE plus an INSERT per hash. Only a concurrent writer that re-added a hash
    // makes it hit a duplicate key; then that chunk falls back to the row-by-row upsert.
    for (const part of chunks([...new Set(hashes)])) {
      try {
        await d.exec(`INSERT INTO sc_cause_signature (signature_hash, cause_id) VALUES ${part.map(() => '(?, ?)').join(', ')}`,
          part.flatMap((h) => [h, causeId]));
      } catch (e) {
        if (!isDuplicateKey(e)) throw e;
        for (const h of part) {
          await upsert(d,
            ['UPDATE sc_cause_signature SET cause_id = ? WHERE signature_hash = ?', [causeId, h]],
            ['INSERT INTO sc_cause_signature (signature_hash, cause_id) VALUES (?, ?)', [h, causeId]]);
        }
      }
    }
  }

  return {
    async insertRun(r) {
      try {
        await d.exec(`INSERT INTO sc_run (${RUN_COLUMNS}) VALUES (${placeholders(23)})`, runParams(r));
        return { inserted: true };
      } catch (e) {
        if (isDuplicateKey(e)) return { inserted: false };
        throw e;
      }
    },

    async insertFailures(list) {
      for (const f of list) {
        try {
          await d.exec(`INSERT INTO sc_failure (${FAILURE_COLUMNS}) VALUES (${placeholders(8)})`, [
            f.id, f.runId, f.testName, f.signatureHash, f.errorLine, f.patternClass, JSON.stringify(f.frames), f.excerpt,
          ]);
        } catch (e) {
          // A retried job step writes the same failure ids again; the first write stands.
          if (!isDuplicateKey(e)) throw e;
        }
      }
    },

    async runs(filter) {
      const where: string[] = [];
      const params: SqlParam[] = [];
      if (filter.repo !== undefined) { where.push('repo = ?'); params.push(filter.repo); }
      if (filter.branch !== undefined) { where.push('branch = ?'); params.push(filter.branch); }
      if (filter.workItemKey !== undefined) { where.push('work_item_key = ?'); params.push(filter.workItemKey); }
      if (filter.signatureHash !== undefined) {
        where.push('id IN (SELECT run_id FROM sc_failure WHERE signature_hash = ?)');
        params.push(filter.signatureHash);
      }
      if (filter.since !== undefined) { where.push('started_at >= ?'); params.push(toIso(filter.since)); }
      const rows = await d.select(
        `SELECT ${RUN_COLUMNS} FROM sc_run${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`
        + ' ORDER BY started_at, run_id, id', params);
      return rows.map(runOf);
    },

    async failures(filter) {
      const where: string[] = [];
      const params: SqlParam[] = [];
      if (filter.runId !== undefined) { where.push('run_id = ?'); params.push(filter.runId); }
      if (filter.signatureHash !== undefined) { where.push('signature_hash = ?'); params.push(filter.signatureHash); }
      if (filter.causeId !== undefined) {
        const [row] = await d.select('SELECT signature_hashes_json FROM sc_cause WHERE id = ?', [filter.causeId]);
        const hashes = row ? json<string[]>(row.signature_hashes_json) : [];
        if (hashes.length === 0) return [];
        where.push(`signature_hash IN (${placeholders(hashes.length)})`);
        params.push(...hashes);
      }
      const rows = await d.select(
        `SELECT ${FAILURE_COLUMNS} FROM sc_failure${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`
        + ' ORDER BY run_id, id', params);
      return rows.map(failureOf);
    },

    async causeBySignature(hash) {
      const [row] = await d.select(
        `SELECT ${CAUSE_COLUMNS} FROM sc_cause WHERE id IN (SELECT cause_id FROM sc_cause_signature WHERE signature_hash = ?)`
        + ' ORDER BY id', [hash]);
      return row ? causeOf(row) : null;
    },

    async causes(filter) {
      const where: string[] = [];
      const params: SqlParam[] = [];
      if (filter?.state !== undefined) { where.push('state = ?'); params.push(filter.state); }
      if (filter?.staleGraph === true) where.push('version > graph_synced_version');
      const rows = await d.select(
        `SELECT ${CAUSE_COLUMNS} FROM sc_cause${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY id`, params);
      return rows.map(causeOf);
    },

    async upsertCause(c) {
      const body: SqlParam[] = [
        c.kind, c.kindEvidence, c.title, c.titleSource, c.state, toIso(c.firstSeenAt), toIso(c.updatedAt),
        c.firstBadSha, c.fixedSha, JSON.stringify(c.signatureHashes), JSON.stringify(c.joins), c.failureCount,
        c.repoCount, c.dayCount, c.simulated ? 1 : 0,
      ];
      const lastComment = isoOrNull(c.lastCommentEventAt);
      await upsert(d,
        [
          // The Jira key and the comment mark have their own writers (setJiraKey, logComment); a cause read before
          // they ran must not wipe them when it is written back (same rule as memoryStore).
          'UPDATE sc_cause SET kind = ?, kind_evidence = ?, title = ?, title_source = ?, state = ?, first_seen_at = ?, '
          + 'updated_at = ?, first_bad_sha = ?, fixed_sha = ?, signature_hashes_json = ?, joins_json = ?, '
          + 'failure_count = ?, repo_count = ?, day_count = ?, simulated = ?, jira_key = COALESCE(jira_key, ?), '
          + `${LATER('last_comment_event_at')}, version = version + 1 WHERE id = ?`,
          [...body, c.jiraKey, lastComment, lastComment, c.id],
        ],
        [
          'INSERT INTO sc_cause (kind, kind_evidence, title, title_source, state, first_seen_at, updated_at, '
          + 'first_bad_sha, fixed_sha, signature_hashes_json, joins_json, failure_count, repo_count, day_count, '
          + 'simulated, jira_key, last_comment_event_at, id, version, jira_state, graph_synced_version) '
          + `VALUES (${placeholders(18)}, 1, 'none', 0)`,
          [...body, c.jiraKey, lastComment, c.id],
        ]);
      await writeSignatureIndex(c.id, c.signatureHashes);
    },

    async claimJiraCreate(causeId) {
      const at = now();
      const changed = await d.exec(
        "UPDATE sc_cause SET jira_state = 'creating', jira_claimed_at = ? WHERE id = ? AND (jira_state IN ('none', 'failed') "
        + "OR (jira_state = 'creating' AND (jira_claimed_at IS NULL OR jira_claimed_at < ?)))",
        [new Date(at).toISOString(), causeId, new Date(at - JIRA_CLAIM_STALE_MS).toISOString()]);
      return changed === 1;
    },

    async setJiraKey(causeId, key, state) {
      // The graph Document shows the issue link, so the cause needs a new version.
      await d.exec('UPDATE sc_cause SET jira_state = ?, jira_key = ?, version = version + 1 WHERE id = ?',
        [state, state === 'created' ? key : null, causeId]);
    },

    async putVerdict(v) {
      const body: SqlParam[] = [
        v.workItemKey, v.verdict, v.evidenceType, v.evidenceRunId, v.evidenceText, v.nextStep,
        JSON.stringify(v.causeIds), toIso(v.computedAt),
      ];
      await upsert(d,
        ['UPDATE sc_verdict SET work_item_key = ?, verdict = ?, evidence_type = ?, evidence_run_id = ?, '
          + 'evidence_text = ?, next_step = ?, cause_ids_json = ?, computed_at = ? WHERE run_id = ?', [...body, v.runId]],
        [`INSERT INTO sc_verdict (work_item_key, verdict, evidence_type, evidence_run_id, evidence_text, next_step, `
          + `cause_ids_json, computed_at, run_id) VALUES (${placeholders(9)})`, [...body, v.runId]]);
    },

    async latestVerdict(workItemKey) {
      // The verdict of the work item's latest run; computedAt breaks ties for runs this store does not hold.
      const [row] = await d.select(
        `SELECT ${VERDICT_COLUMNS.split(', ').map((c) => `v.${c}`).join(', ')} FROM sc_verdict v `
        + 'LEFT JOIN sc_run r ON r.id = v.run_id WHERE v.work_item_key = ? '
        + 'ORDER BY r.started_at DESC, r.run_id DESC, r.id DESC, v.computed_at DESC, v.run_id DESC LIMIT 1',
        [workItemKey]);
      return row ? verdictOf(row) : null;
    },

    async logComment(causeId, throughEventAt, runCount) {
      const through = toIso(throughEventAt);
      await d.exec('INSERT INTO sc_comment_log (id, cause_id, posted_at, through_event_at, run_count) VALUES (?, ?, ?, ?, ?)',
        [newId(), causeId, new Date(now()).toISOString(), through, runCount]);
      // STATUS finding 2: the cause carries its own baseline, or the first comment repeats what the Bug lists.
      await d.exec(`UPDATE sc_cause SET ${LATER('last_comment_event_at')} WHERE id = ?`, [through, through, causeId]);
    },

    async markGraphSynced(causeId, version) {
      await d.exec('UPDATE sc_cause SET graph_synced_version = CASE WHEN graph_synced_version < ? THEN ? '
        + 'ELSE graph_synced_version END WHERE id = ?', [version, version, causeId]);
    },

    async resetGraphSync() {
      await d.exec('UPDATE sc_cause SET graph_synced_version = 0');
    },

    async removeSource(source, alsoRunIds = []) {
      const removed = alsoRunIds.length === 0
        ? await deleteRunsWhere('source = ?', [source])
        : await deleteRunsWhere(`source = ? OR id IN (${placeholders(alsoRunIds.length)})`, [source, ...alsoRunIds]);
      // Failures whose run is gone (left by an older processRun that adopted a removed run) would keep a cause alive.
      await d.exec('DELETE FROM sc_failure WHERE run_id NOT IN (SELECT id FROM sc_run)');
      const live = new Set((await d.select('SELECT DISTINCT signature_hash FROM sc_failure')).map((r) => str(r.signature_hash)));
      const gone = (await d.select('SELECT id, signature_hashes_json FROM sc_cause'))
        .filter((r) => !json<string[]>(r.signature_hashes_json).some((h) => live.has(h)))
        .map((r) => str(r.id));
      for (const part of chunks(gone)) {
        const marks = placeholders(part.length);
        await d.exec(`DELETE FROM sc_cause_signature WHERE cause_id IN (${marks})`, part);
        await d.exec(`DELETE FROM sc_comment_log WHERE cause_id IN (${marks})`, part);
        await d.exec(`DELETE FROM sc_cause WHERE id IN (${marks})`, part);
      }
      return removed;
    },

    async setPrOpenedAt(repo, prNumber, openedAt) {
      return d.exec('UPDATE sc_run SET pr_opened_at = ? WHERE repo = ? AND pr_number = ? AND pr_opened_at IS NULL',
        [toIso(openedAt), repo, prNumber]);
    },

    async removeLiveBefore(beforeIso) {
      return deleteRunsWhere("source = 'live' AND started_at < ?", [toIso(beforeIso)]);
    },

    async removeExpiredCounters() {
      return d.exec('DELETE FROM sc_counter WHERE expires_at < ?', [new Date(now()).toISOString()]);
    },

    async hasRun(id) {
      return (await d.select('SELECT id FROM sc_run WHERE id = ?', [id])).length > 0;
    },
  };
}

/** Counter windows older than this are swept by retention; two days covers the longest (daily) window. */
const COUNTER_TTL_MS = 2 * 86_400_000;

/**
 * STATUS finding 4: an atomic counter. KVS has no increment and its transact conditions work only on custom
 * entities, so the count lives in sc_counter and each call is one `n = n + 1` UPDATE (or the first INSERT).
 * The read after it can see a later caller's increment too, so under a race a call may read a count higher than
 * its own: a cap built on it can refuse one call too many, but can never allow one too many.
 */
export function sqlCounter(deps: Pick<SqlStoreDeps, 'sql' | 'now'> = {}): CapCounter {
  const d = db(deps);
  const now = deps.now ?? Date.now;
  return {
    async incr(key, windowKey) {
      const k = `${key}:${windowKey}`;
      const expires = new Date(now() + COUNTER_TTL_MS).toISOString();
      await upsert(d,
        ['UPDATE sc_counter SET n = n + 1 WHERE k = ?', [k]],
        ['INSERT INTO sc_counter (k, n, expires_at) VALUES (?, 1, ?)', [k, expires]]);
      const [row] = await d.select('SELECT n FROM sc_counter WHERE k = ?', [k]);
      return row ? num(row.n) : 1;
    },
  };
}
