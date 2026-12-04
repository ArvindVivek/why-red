// SQL fakes. Unit tests never parse SQL text (design section 12): each module's store is faked
// through its own interface, built on FakeTable below. The SQL text itself is exercised live.
//
// 1. FakeTable<Row>: an in-memory table with unique keys.
//      const jobs = new FakeTable<JobRow>('kit_job', [['id'], ['idem_key']]);
//      jobs.insert(row)                 // throws duplicateKeyError() on a unique clash
//      jobs.select((r) => r.id === id)  // copies of matching rows
//      jobs.update((r) => r.id === id && r.step === 0, { status: 'running' })  // returns affected count
//      jobs.delete((r) => r.id === id)  // returns deleted count
//    A store fake implements the module's store interface with FakeTable calls, then the test
//    replaces the real store with vi.mock('./store', ...).
//
// 2. fakeSql / fakeMigrationRunner: a fake @forge/sql module for code that talks to it directly
//    (migrations, and a store's own SQL smoke tests). It records every statement and lets a test
//    script replies by regex:
//      vi.mock('@forge/sql', async () => (await import('../testing/sql')).sqlModule());
//      fakeSql.on(/SELECT .* FROM kit_job/i, (params) => ({ rows: [...] }));
//    Unmatched statements return { rows: [] } for SELECT and { rows: { affectedRows: 0 } } otherwise.
import { isDuplicateKeyError } from '../internal/sql';

/**
 * The error Forge SQL raises on a unique-key clash, in its live shape (On Notice, cg26-build,
 * 2026-12-04): the top level says only 'Unknown SQL execution error', and the MySQL detail is in
 * context.debug. isDuplicateKeyError() recognizes it.
 */
export function duplicateKeyError(table: string, key: string): Error {
  const e = new Error('Unknown SQL execution error') as Error & { code: string; context: unknown };
  e.code = 'SQL_EXECUTION_ERROR';
  e.context = {
    debug: { message: `ERROR 1062 (23000): Duplicate entry '?' for key '${table}.${key}'`, code: 'ER_DUP_ENTRY', errno: 1062 },
  };
  return e;
}

// Self-check at import: the fake's error must be what the kit treats as a duplicate.
if (!isDuplicateKeyError(duplicateKeyError('t', 'k'))) throw new Error('fake duplicateKeyError drifted');

export class FakeTable<Row extends Record<string, unknown>> {
  rows: Row[] = [];
  /** When set, the next insert/update/delete throws this error once. */
  failNext: Error | null = null;

  constructor(readonly name: string, private readonly uniqueKeys: (keyof Row)[][] = []) {}

  reset(): void {
    this.rows = [];
    this.failNext = null;
  }

  private maybeFail(): void {
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
  }

  private clash(candidate: Row, ignore?: Row): (keyof Row)[] | undefined {
    return this.uniqueKeys.find((cols) =>
      this.rows.some((r) => r !== ignore && cols.every((c) => r[c] === candidate[c] && r[c] !== undefined && r[c] !== null)),
    );
  }

  insert(row: Row): void {
    this.maybeFail();
    const cols = this.clash(row);
    if (cols) throw duplicateKeyError(this.name, cols.map((c) => String(row[c])).join('-'));
    this.rows.push({ ...row });
  }

  select(pred: (row: Row) => boolean = () => true): Row[] {
    return this.rows.filter(pred).map((r) => ({ ...r }));
  }

  update(pred: (row: Row) => boolean, patch: Partial<Row> | ((row: Row) => Partial<Row>)): number {
    this.maybeFail();
    let n = 0;
    for (let i = 0; i < this.rows.length; i++) {
      const current = this.rows[i] as Row;
      if (!pred(current)) continue;
      const next = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) };
      const cols = this.clash(next, current);
      if (cols) throw duplicateKeyError(this.name, cols.map((c) => String(next[c])).join('-'));
      this.rows[i] = next;
      n++;
    }
    return n;
  }

  delete(pred: (row: Row) => boolean): number {
    this.maybeFail();
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => !pred(r));
    return before - this.rows.length;
  }
}

// ---- fake @forge/sql ----

export interface SqlCall { query: string; params: unknown[]; kind: 'prepare' | 'raw' | 'ddl' }
type SqlReply = { rows: unknown } | Promise<{ rows: unknown }>;
type SqlHandler = (params: unknown[], query: string) => SqlReply;

export class FakeSql {
  calls: SqlCall[] = [];
  private handlers: { pattern: RegExp; handler: SqlHandler }[] = [];

  reset(): void {
    this.calls = [];
    this.handlers = [];
  }

  /** Reply to statements matching `pattern`. Later registrations win. A handler may throw. */
  on(pattern: RegExp, handler: SqlHandler): void {
    this.handlers.unshift({ pattern, handler });
  }

  private async run(query: string, params: unknown[], kind: SqlCall['kind']): Promise<{ rows: unknown }> {
    this.calls.push({ query, params, kind });
    const h = this.handlers.find((x) => x.pattern.test(query));
    if (h) return h.handler(params, query);
    return /^\s*select/i.test(query) ? { rows: [] } : { rows: { affectedRows: 0 } };
  }

  prepare(query: string) {
    let params: unknown[] = [];
    const statement = {
      query,
      bindParams: (...args: unknown[]) => {
        params = args;
        return statement;
      },
      execute: () => this.run(query, params, 'prepare'),
    };
    return statement;
  }

  executeRaw(query: string): Promise<{ rows: unknown }> {
    return this.run(query, [], 'raw');
  }

  executeDDL(query: string): Promise<{ rows: unknown }> {
    return this.run(query, [], 'ddl');
  }
}

/**
 * Fake migrationRunner. Like the real one it keeps an enqueued list and run() applies, in order,
 * each enqueued name that has not been applied before, returning the names it applied.
 * `applied` survives reset() only if you pass keepApplied = true (to model a second invocation).
 */
export class FakeMigrationRunner {
  enqueued: { name: string; statement: string }[] = [];
  applied: string[] = [];
  runs: string[][] = [];
  failOn: string | null = null;

  reset(keepApplied = false): void {
    this.enqueued = [];
    this.runs = [];
    this.failOn = null;
    if (!keepApplied) this.applied = [];
  }

  enqueue(name: string, statement: string): this {
    if (!this.enqueued.some((m) => m.name === name)) this.enqueued.push({ name, statement });
    return this;
  }

  getEnqueued(): { name: string; statement: string }[] {
    return [...this.enqueued];
  }

  async list(): Promise<{ id: number; name: string; migratedAt: Date }[]> {
    return this.applied.map((name, i) => ({ id: i + 1, name, migratedAt: new Date(0) }));
  }

  async run(): Promise<string[]> {
    const done: string[] = [];
    for (const m of this.enqueued) {
      if (this.applied.includes(m.name)) continue;
      if (this.failOn === m.name) throw new Error(`migration failed: ${m.name}`);
      this.applied.push(m.name);
      done.push(m.name);
    }
    this.runs.push(done);
    return done;
  }
}

export const fakeSql = new FakeSql();
export const fakeMigrationRunner = new FakeMigrationRunner();

export const fakeErrorCodes = {
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
  SQL_EXECUTION_ERROR: 'SQL_EXECUTION_ERROR',
  INVALID_SQL_QUERY: 'INVALID_SQL_QUERY',
  QUERY_TIMED_OUT: 'QUERY_TIMED_OUT',
  APP_NOT_ENABLED: 'APP_NOT_ENABLED',
} as const;

/** The object to return from a vi.mock('@forge/sql') factory. */
export function sqlModule() {
  return { sql: fakeSql, default: fakeSql, migrationRunner: fakeMigrationRunner, errorCodes: fakeErrorCodes };
}
