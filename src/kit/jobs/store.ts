// Every SQL statement on kit_job lives here, behind JobStore, so the job runner never builds SQL
// and unit tests fake this interface with FakeTable instead of parsing SQL (design section 12).
// Times cross the interface as epoch ms; this module turns them into DATETIME(3) values.
import { sql } from '../internal/runtime';
import { affectedRows, fromSqlDate, toSqlDate } from '../internal/sql';
import type { JobStatus } from '../types';

export type JobRow = {
  id: string;
  type: string;
  idemKey: string;
  status: JobStatus['status'];
  step: number;                // 0-based index of the next step to run; equals total when done
  total: number;
  attempt: number;             // tries of the current step
  reaped: number;              // times the reaper re-queued this job
  message: string;
  payloadJson: string;
  stateJson: string | null;
  heartbeatAt: number | null;
  createdAt: number;
  updatedAt: number;
  owner: string | null;        // account id of the person who started it; null for triggers and consumers
};

export interface JobStore {
  /** Insert a new row. Throws Forge SQL's duplicate-key error when idemKey already exists. */
  insert(row: JobRow): Promise<void>;
  findIdByIdemKey(idemKey: string): Promise<string | null>;
  get(id: string): Promise<JobRow | null>;
  /**
   * The guarded claim (contract C10): status -> running, heartbeat -> at, attempt + 1, only when
   * the row is at `step` and is queued, or running with a heartbeat older than staleBefore.
   * Returns the number of rows changed.
   */
  claim(id: string, step: number, at: number, staleBefore: number): Promise<number>;
  /** progress(): new message and a fresh heartbeat on a running job. */
  touch(id: string, message: string, at: number): Promise<void>;
  /**
   * Save a finished step: state, step + 1, attempt 0, and status queued (more steps) or done.
   * Guarded on the step and status = running; returns the number of rows changed.
   */
  saveStep(id: string, step: number, stateJson: string | null, status: 'queued' | 'done', at: number): Promise<number>;
  /** A failed attempt that will be retried: back to queued, attempt kept. */
  requeue(id: string, at: number): Promise<void>;
  fail(id: string, message: string, at: number): Promise<void>;
  /** Running with heartbeat before runningBefore, or queued and untouched since queuedBefore. */
  findStale(runningBefore: number, queuedBefore: number, limit: number): Promise<JobRow[]>;
  /** The reaper's re-queue: reaped + 1, status queued, guarded on the reaped count it read. */
  markReaped(id: string, reapedSeen: number, at: number): Promise<number>;
}

const COLUMNS =
  'id, type, idem_key, status, step, total, attempt, reaped, message, payload_json, state_json, heartbeat_at, created_at, updated_at, owner_account_id';

type DbRow = {
  id: string;
  type: string;
  idem_key: string;
  status: string;
  step: number | string;
  total: number | string;
  attempt: number | string;
  reaped: number | string;
  message: string | null;
  payload_json: string;
  state_json: string | null;
  heartbeat_at: unknown;
  created_at: unknown;
  updated_at: unknown;
  owner_account_id?: string | null;
};

function toRow(r: DbRow): JobRow {
  return {
    id: r.id,
    type: r.type,
    idemKey: r.idem_key,
    status: r.status as JobRow['status'],
    step: Number(r.step),
    total: Number(r.total),
    attempt: Number(r.attempt),
    reaped: Number(r.reaped),
    message: r.message ?? '',
    payloadJson: r.payload_json,
    stateJson: r.state_json,
    heartbeatAt: r.heartbeat_at === null || r.heartbeat_at === undefined ? null : fromSqlDate(r.heartbeat_at),
    createdAt: fromSqlDate(r.created_at),
    updatedAt: fromSqlDate(r.updated_at),
    owner: r.owner_account_id ?? null,
  };
}

async function run(query: string, ...params: unknown[]): Promise<unknown> {
  return sql.prepare(query).bindParams(...params).execute();
}

async function select(query: string, ...params: unknown[]): Promise<DbRow[]> {
  const result = (await run(query, ...params)) as { rows?: unknown };
  return Array.isArray(result.rows) ? (result.rows as DbRow[]) : [];
}

export const jobStore: JobStore = {
  async insert(row) {
    await run(
      `INSERT INTO kit_job (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id, row.type, row.idemKey, row.status, row.step, row.total, row.attempt, row.reaped, row.message,
      row.payloadJson, row.stateJson, row.heartbeatAt === null ? null : toSqlDate(row.heartbeatAt),
      toSqlDate(row.createdAt), toSqlDate(row.updatedAt), row.owner,
    );
  },

  async findIdByIdemKey(idemKey) {
    const rows = await select('SELECT id FROM kit_job WHERE idem_key = ? LIMIT 1', idemKey);
    return rows[0]?.id ?? null;
  },

  async get(id) {
    const rows = await select(`SELECT ${COLUMNS} FROM kit_job WHERE id = ?`, id);
    return rows[0] ? toRow(rows[0]) : null;
  },

  async claim(id, step, at, staleBefore) {
    const result = await run(
      "UPDATE kit_job SET status = 'running', heartbeat_at = ?, attempt = attempt + 1, updated_at = ? " +
        "WHERE id = ? AND step = ? AND (status = 'queued' OR (status = 'running' AND heartbeat_at < ?))",
      toSqlDate(at), toSqlDate(at), id, step, toSqlDate(staleBefore),
    );
    return affectedRows(result);
  },

  async touch(id, message, at) {
    await run(
      "UPDATE kit_job SET message = ?, heartbeat_at = ?, updated_at = ? WHERE id = ? AND status = 'running'",
      message, toSqlDate(at), toSqlDate(at), id,
    );
  },

  async saveStep(id, step, stateJson, status, at) {
    const result = await run(
      'UPDATE kit_job SET state_json = ?, step = step + 1, attempt = 0, status = ?, heartbeat_at = NULL, updated_at = ? ' +
        "WHERE id = ? AND step = ? AND status = 'running'",
      stateJson, status, toSqlDate(at), id, step,
    );
    return affectedRows(result);
  },

  async requeue(id, at) {
    await run(
      "UPDATE kit_job SET status = 'queued', heartbeat_at = NULL, updated_at = ? WHERE id = ? AND status = 'running'",
      toSqlDate(at), id,
    );
  },

  async fail(id, message, at) {
    await run(
      "UPDATE kit_job SET status = 'failed', message = ?, heartbeat_at = NULL, updated_at = ? WHERE id = ?",
      message, toSqlDate(at), id,
    );
  },

  async findStale(runningBefore, queuedBefore, limit) {
    // LIMIT is a kit constant, not user input; it is inlined because some MySQL front ends reject
    // a bound LIMIT parameter.
    const n = Math.max(1, Math.trunc(limit));
    const rows = await select(
      `SELECT ${COLUMNS} FROM kit_job ` +
        "WHERE (status = 'running' AND heartbeat_at < ?) OR (status = 'queued' AND updated_at < ?) " +
        `ORDER BY updated_at LIMIT ${n}`,
      toSqlDate(runningBefore), toSqlDate(queuedBefore),
    );
    return rows.map(toRow);
  },

  async markReaped(id, reapedSeen, at) {
    const result = await run(
      "UPDATE kit_job SET reaped = reaped + 1, status = 'queued', heartbeat_at = NULL, updated_at = ? " +
        "WHERE id = ? AND reaped = ? AND status IN ('queued', 'running')",
      toSqlDate(at), id, reapedSeen,
    );
    return affectedRows(result);
  },
};
