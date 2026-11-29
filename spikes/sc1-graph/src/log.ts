import { kvs } from '@forge/kvs';

// Every request and response the spike sends or gets is logged twice: as a shape (keys and types, which is
// what the real code needs) and as a value cut to a safe length. Both go to `forge logs` and to a short ring
// in KVS that the spike page shows, so the screenshots carry the evidence.

const LOG_KEY = 'sc1:log';
// 30 entries of at most 1,500 characters stay far below the KVS value limit and fit one screen.
const RING_SIZE = 30;
const ENTRY_CHARS = 1500;
const CONSOLE_CHARS = 4000;
const SECRET_KEY = /secret|token|authorization|password|cookie/i;

export interface LogEntry {
  at: string;
  label: string;
  shape: unknown;
  value: string;
}

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY.test(k) ? '[redacted]' : redact(v);
    }
    return out;
  }
  return value;
}

/** The structure of a value: object keys with their shapes, arrays as [shape of first item, length]. */
export function shapeOf(value: unknown, depth = 0): unknown {
  if (depth > 6) return '…';
  if (Array.isArray(value)) {
    return value.length === 0 ? '[] (empty)' : [shapeOf(value[0], depth + 1), `length ${value.length}`];
  }
  if (value === null) return 'null';
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = shapeOf(v, depth + 1);
    return out;
  }
  return typeof value;
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(redact(value));
  } catch {
    return String(value);
  }
}

export async function logShape(label: string, value: unknown): Promise<void> {
  const json = safeJson(value);
  const entry: LogEntry = {
    at: new Date().toISOString(),
    label,
    shape: shapeOf(redact(value)),
    value: json.length > ENTRY_CHARS ? `${json.slice(0, ENTRY_CHARS)}… (${json.length} chars)` : json,
  };
  console.log(`[sc1] ${label} shape=${JSON.stringify(entry.shape)}`);
  console.log(`[sc1] ${label} value=${json.slice(0, CONSOLE_CHARS)}`);
  try {
    const ring = (await kvs.get<LogEntry[]>(LOG_KEY)) ?? [];
    await kvs.set(LOG_KEY, [entry, ...ring].slice(0, RING_SIZE));
  } catch (e) {
    console.error('[sc1] could not store the log entry', e);
  }
}

export async function readLog(): Promise<LogEntry[]> {
  return (await kvs.get<LogEntry[]>(LOG_KEY)) ?? [];
}

export async function clearLog(): Promise<void> {
  await kvs.delete(LOG_KEY);
}
