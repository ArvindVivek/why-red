// The per-call ledger (contract C9, design sections 5 and 11). All kit_ai_call SQL lives here,
// behind TraceStore, so unit tests fake the interface instead of parsing SQL text (design section
// 12). The DDL is owned by WP F (src/sql/migrations.ts). Rows and log lines carry only metadata:
// hashes, counts, model names and codes, never prompt text, answer text or the key (rule 2).
import { sql } from '../internal/runtime';
import { now } from '../internal/clock';
import { newId, sha256Hex } from '../internal/hash';
import { logSafe, logWarn } from '../internal/log';
import { toSqlDate } from '../internal/sql';
import type { InternalCode, LlmResult, LlmUsage } from '../types';

export type FailReason = Extract<LlmResult<unknown>, { ok: false }>['reason'];

/** One kit_ai_call row; column names are the design section 5 names. created_at is a DATETIME(3) string. */
export type AiCallRow = {
  id: string;
  install_id: string;
  job: string;
  input_hash: string;
  provider: 'claude' | 'forge-llm';
  model: string;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  cached: 0 | 1;
  ok: 0 | 1;
  reason: FailReason | null;
  ms: number;
  created_at: string;
};

export interface TraceStore {
  insert(row: AiCallRow): Promise<void>;
}

export const AI_CALL_COLUMNS = [
  'id', 'install_id', 'job', 'input_hash', 'provider', 'model', 'tokens_in', 'tokens_out',
  'cost_usd', 'cached', 'ok', 'reason', 'ms', 'created_at',
] as const satisfies readonly (keyof AiCallRow)[];

const INSERT_SQL =
  `INSERT INTO kit_ai_call (${AI_CALL_COLUMNS.join(', ')}) VALUES (${AI_CALL_COLUMNS.map(() => '?').join(', ')})`;

export const traceStore: TraceStore = {
  async insert(row) {
    await sql
      .prepare(INSERT_SQL)
      .bindParams(...AI_CALL_COLUMNS.map((c) => row[c]))
      .execute();
  },
};

// The column is DECIMAL(12,6); rounding here keeps the stored and logged amounts identical.
const COST_DECIMALS = 6;
// VARCHAR(64) and VARCHAR(96) in the DDL; a longer value would make the insert fail.
const JOB_MAX = 64;
const MODEL_MAX = 96;

/** input_hash: sha256(system + '\n' + user) in hex (contract C9). */
export function inputHash(system: string, user: string): string {
  return sha256Hex(`${system}\n${user}`);
}

export interface TraceEntry {
  installId: string;
  job: string;
  inputHash: string;
  usage: LlmUsage;              // usage.model is the model that answered (or was asked, on an error)
  ok: boolean;
  reason: FailReason | null;    // null when the attempt gave a valid answer
  code?: InternalCode;          // appended to the model column on an error, e.g. 'claude-haiku-5-5#busy'
}

/** Turn one HTTP call (or cache hit) into its kit_ai_call row. */
export function buildRow(entry: TraceEntry): AiCallRow {
  const { usage } = entry;
  const model = entry.code ? `${usage.model}#${entry.code}` : usage.model;
  return {
    id: newId(),
    install_id: entry.installId,
    job: entry.job.slice(0, JOB_MAX),
    input_hash: entry.inputHash,
    provider: usage.provider,
    model: model.slice(0, MODEL_MAX),
    tokens_in: Math.max(0, Math.round(usage.tokensIn)),
    tokens_out: Math.max(0, Math.round(usage.tokensOut)),
    cost_usd: Number(usage.costUsd.toFixed(COST_DECIMALS)),
    cached: usage.cached ? 1 : 0,
    ok: entry.ok ? 1 : 0,
    reason: entry.reason,
    ms: Math.max(0, Math.round(usage.ms)),
    created_at: toSqlDate(now()),
  };
}

/**
 * Write the log line and the kit_ai_call row for one HTTP call or cache hit. Never throws: before
 * the migrations finish the table may not exist, so a failed insert is skipped with a log line.
 */
export async function writeTrace(entry: TraceEntry): Promise<void> {
  const row = buildRow(entry);
  logSafe('llm', 'call', {
    job: row.job,
    provider: row.provider,
    model: row.model,
    in: row.tokens_in,
    out: row.tokens_out,
    cached: row.cached,
    ms: row.ms,
    cost: row.cost_usd.toFixed(COST_DECIMALS),
    ok: row.ok,
    reason: row.reason ?? undefined,
  });
  try {
    await traceStore.insert(row);
  } catch (e) {
    const err = e as { name?: unknown; code?: unknown };
    logWarn('llm', 'trace write skipped', {
      job: row.job,
      error: typeof err?.name === 'string' ? err.name : 'Error',
      code: typeof err?.code === 'string' ? err.code : undefined,
    });
  }
}
