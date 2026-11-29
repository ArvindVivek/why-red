// A SqlClient over node:sqlite, so sqlStore's exact SQL and the exact migrations run in tests. The kit's own SQL
// fakes answer by regex and never run SQL (kit rc1 finding k), so they cannot check a schema or a WHERE clause.
// SQLite reports matched rows for UPDATE where TiDB reports changed rows; sqlStore never relies on the difference
// (every UPDATE it counts also bumps a version or a time, and upsert() falls back on a duplicate key).
import { DatabaseSync } from 'node:sqlite';
import { APP_MIGRATIONS } from '../../src/store/migrations';
import type { SqlClient, SqlStatement } from '../../src/store/sqlStore';

export interface SqliteClient extends SqlClient {
  db: DatabaseSync;
  /** Every query prepared, in order. */
  log: string[];
}

export function sqliteClient(): SqliteClient {
  const db = new DatabaseSync(':memory:');
  for (const m of APP_MIGRATIONS) db.exec(m.ddl);
  const log: string[] = [];
  return {
    db,
    log,
    prepare(query: string): SqlStatement {
      log.push(query);
      let params: (string | number | null)[] = [];
      const statement: SqlStatement = {
        bindParams(...p) {
          params = p;
          return statement;
        },
        async execute() {
          try {
            const stmt = db.prepare(query);
            if (/^\s*SELECT/i.test(query)) return { rows: stmt.all(...params) };
            const result = stmt.run(...params);
            return { rows: { affectedRows: Number(result.changes) } };
          } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            // The same shape Forge SQL gives a duplicate key, so sqlStore's isDuplicateKey sees it.
            if (/UNIQUE constraint failed/.test(message)) throw Object.assign(new Error(`Duplicate entry: ${message}`), { code: 'ER_DUP_ENTRY' });
            throw e;
          }
        },
      };
      return statement;
    },
  };
}
