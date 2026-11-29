// All SQL for kit_seed_object (design section 5 columns, contract C13), behind one interface so
// unit tests fake the table with FakeTable and never parse SQL text (design section 12).
import { sql } from '../internal/runtime';
import { fromSqlDate, toSqlDate } from '../internal/sql';

export type SeedProduct = 'jira' | 'confluence' | 'jsm';
export type SeedType = 'project' | 'issue' | 'request' | 'comment' | 'space' | 'page';

export interface SeedRow extends Record<string, unknown> {
  id: string;
  seed_tag: string;
  product: SeedProduct;
  type: SeedType;
  external_key: string;
  object_id: string;
  parent_key: string | null;      // a comment's parent external key; null for everything else
  seq: number | null;             // a comment's place under its parent; null for everything else
  created_at: number;             // epoch ms (the real store converts to DATETIME(3))
}

export interface SeedStore {
  find(seedTag: string, externalKey: string): Promise<SeedRow | null>;
  /** Throws a unique-key error (isDuplicateKeyError) when (seed_tag, external_key) is taken. */
  insert(row: SeedRow): Promise<void>;
  deleteRow(seedTag: string, externalKey: string): Promise<void>;
  listByTag(seedTag: string): Promise<SeedRow[]>;
  /** Comments recorded under one parent, in seq order. */
  listChildren(seedTag: string, parentKey: string): Promise<SeedRow[]>;
}

const COLUMNS = 'id, seed_tag, product, type, external_key, object_id, parent_key, seq, created_at';

async function query(statement: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const result = (await sql.prepare(statement).bindParams(...params).execute()) as unknown as { rows?: unknown };
  return Array.isArray(result.rows) ? (result.rows as Record<string, unknown>[]) : [];
}

function toRow(r: Record<string, unknown>): SeedRow {
  return {
    id: String(r.id),
    seed_tag: String(r.seed_tag),
    product: String(r.product) as SeedProduct,
    type: String(r.type) as SeedType,
    external_key: String(r.external_key),
    object_id: String(r.object_id),
    parent_key: r.parent_key === null || r.parent_key === undefined ? null : String(r.parent_key),
    seq: r.seq === null || r.seq === undefined ? null : Number(r.seq),
    created_at: fromSqlDate(r.created_at),
  };
}

export const seedStore: SeedStore = {
  async find(seedTag, externalKey) {
    const rows = await query(`SELECT ${COLUMNS} FROM kit_seed_object WHERE seed_tag = ? AND external_key = ?`, [seedTag, externalKey]);
    const first = rows[0];
    return first ? toRow(first) : null;
  },

  async insert(row) {
    await query(
      `INSERT INTO kit_seed_object (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.seed_tag, row.product, row.type, row.external_key, row.object_id, row.parent_key, row.seq, toSqlDate(row.created_at)],
    );
  },

  async deleteRow(seedTag, externalKey) {
    await query('DELETE FROM kit_seed_object WHERE seed_tag = ? AND external_key = ?', [seedTag, externalKey]);
  },

  async listByTag(seedTag) {
    const rows = await query(`SELECT ${COLUMNS} FROM kit_seed_object WHERE seed_tag = ? ORDER BY created_at, external_key`, [seedTag]);
    return rows.map(toRow);
  },

  async listChildren(seedTag, parentKey) {
    const rows = await query(`SELECT ${COLUMNS} FROM kit_seed_object WHERE seed_tag = ? AND parent_key = ? ORDER BY seq`, [seedTag, parentKey]);
    return rows.map(toRow);
  },
};
