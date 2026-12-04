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

/** A duplicate key the way @forge/sql reports it (ForgeSQLAPIError: code, message and context). */
export function forgeDuplicateError(query: string): Error {
  return Object.assign(new Error('Unknown SQL execution error'), {
    name: 'ForgeSQLError',
    code: 'SQL_EXECUTION_ERROR',
    context: {
      debug: { message: "ERROR 1062 (23000): Duplicate entry '?' for key 'PRIMARY'", code: 'ER_DUP_ENTRY', errno: 1062, sql: query },
      queryType: 'insert',
    },
  });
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
            // The shape Forge SQL really throws for a duplicate key (seen live 2026-12-04): a generic code and message,
            // with the database's code only in context.debug. A friendlier fake hid that isDuplicateKey missed it.
            if (/UNIQUE constraint failed/.test(message)) throw forgeDuplicateError(query);
            throw e;
          }
        },
      };
      return statement;
    },
  };
}
