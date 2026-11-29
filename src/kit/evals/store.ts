// All kit_eval_result SQL lives here, behind EvalStore, so unit tests fake the interface instead of
// parsing SQL text (design section 12). The DDL is owned by WP F (src/sql/migrations.ts).
import { sql } from '@forge/sql';

/** One kit_eval_result row; column names are the design section 5 names. ran_at is a DATETIME(3) string. */
export type EvalRow = {
  id: string;
  set_id: string;
  n: number;
  metrics_json: string;
  labels_hash: string;
  prompt_hash: string;
  ms: number;
  ran_at: string;
};

export interface EvalStore {
  insert(row: EvalRow): Promise<void>;
  /** The newest row for a set, or null when the set has never run. */
  latest(setId: string): Promise<EvalRow | null>;
}

export const evalStore: EvalStore = {
  async insert(row) {
    await sql
      .prepare(
        'INSERT INTO kit_eval_result (id, set_id, n, metrics_json, labels_hash, prompt_hash, ms, ran_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bindParams(row.id, row.set_id, row.n, row.metrics_json, row.labels_hash, row.prompt_hash, row.ms, row.ran_at)
      .execute();
  },

  async latest(setId) {
    const result = await sql
      .prepare(
        'SELECT id, set_id, n, metrics_json, labels_hash, prompt_hash, ms, ran_at FROM kit_eval_result WHERE set_id = ? ORDER BY ran_at DESC LIMIT 1',
      )
      .bindParams(setId)
      .execute();
    const rows = result.rows as EvalRow[] | undefined;
    return rows?.[0] ?? null;
  },
};
