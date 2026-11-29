// Small helpers every SQL store shares, so each one formats dates and spots duplicate keys the
// same way. The stores themselves (jobs/store.ts, seed, trace, evals) own their SQL text.

/** True when a Forge SQL error is a unique-key violation (MySQL error 1062, "Duplicate entry"). */
export function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; message?: unknown; errno?: unknown; debug?: unknown };
  if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062) return true;
  const text = `${typeof e.message === 'string' ? e.message : ''} ${safeString(e.debug)}`;
  return /duplicate entry|ER_DUP_ENTRY|\b1062\b/i.test(text);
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
