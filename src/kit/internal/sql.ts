// Small helpers every SQL store shares, so each one formats dates and spots duplicate keys the
// same way. The stores themselves (jobs/store.ts, seed, trace, evals) own their SQL text.

/**
 * True when a Forge SQL error is a unique-key violation (MySQL error 1062, "Duplicate entry").
 * Live, Forge SQL throws code 'SQL_EXECUTION_ERROR' with the message 'Unknown SQL execution
 * error', and the MySQL detail sits only in `context.debug` ({ code: 'ER_DUP_ENTRY', errno: 1062,
 * message }). v0.1.1 looked at the top level only, so a repeated idem key threw instead of
 * returning the existing job.
 */
export function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; message?: unknown; errno?: unknown; debug?: unknown; context?: { debug?: unknown } };
  if (isDupShape(e)) return true;
  const debug = e.context && typeof e.context === 'object' ? e.context.debug : undefined;
  if (debug && typeof debug === 'object' && isDupShape(debug as typeof e)) return true;
  const text = `${typeof e.message === 'string' ? e.message : ''} ${safeString(e.debug)} ${safeString(debug)}`;
  return /duplicate entry|ER_DUP_ENTRY|\b1062\b/i.test(text);
}

function isDupShape(e: { code?: unknown; errno?: unknown }): boolean {
  return e.code === 'ER_DUP_ENTRY' || e.errno === 1062 || e.errno === '1062';
}

function safeString(v: unknown): string {
  if (v === undefined || v === null) return '';
  try {
    return typeof v === 'string' ? v : JSON.stringify(v);
  } catch {
    return '';
  }
}

/** Epoch ms to a MySQL DATETIME(3) literal in UTC: 'YYYY-MM-DD HH:MM:SS.mmm'. */
export function toSqlDate(ms: number): string {
  return new Date(ms).toISOString().replace('T', ' ').replace('Z', '');
}

/** A DATETIME(3) value read back from Forge SQL (string or Date) to epoch ms. */
export function fromSqlDate(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const iso = value.replace(' ', 'T');
    const hasZone = /(Z|[+-]\d\d:\d\d)$/.test(iso);
    return Date.parse(hasZone ? iso : `${iso}Z`);
  }
  return NaN;
}

/** affectedRows from an UPDATE/DELETE/INSERT result, or 0 when the driver did not report it. */
export function affectedRows(result: unknown): number {
  const rows = (result as { rows?: { affectedRows?: unknown } } | undefined)?.rows;
  const n = rows && typeof rows === 'object' ? (rows as { affectedRows?: unknown }).affectedRows : undefined;
  return typeof n === 'number' ? n : 0;
}
