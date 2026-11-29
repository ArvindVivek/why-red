// Safe logging (contract C9, CLAUDE.md rule 2). Every kit log line goes through logSafe or
// logWarn, which clip each value and redact anything that looks like an Anthropic key.
// Callers pass only metadata (ids, counts, codes, model names), never prompt or answer text.

// Why 200: long enough for an id, a model name or an error code with context; short enough that
// a value passed by mistake cannot leak a whole prompt into the logs.
export const LOG_VALUE_MAX = 200;

const KEY_PATTERN = /sk-[A-Za-z0-9_-]+/g;

/** Replace every `sk-...` string with `sk-[redacted]`. */
export function redact(text: string): string {
  return text.replace(KEY_PATTERN, 'sk-[redacted]');
}

/** Redact, then cut to `max` characters (an ellipsis marks the cut). */
export function clip(value: unknown, max: number = LOG_VALUE_MAX): string {
  let text: string;
  if (typeof value === 'string') text = value;
  else if (value instanceof Error) text = `${value.name}: ${value.message}`;
  else {
    try {
      text = JSON.stringify(value) ?? String(value);
    } catch {
      text = String(value);
    }
  }
  text = redact(text);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export type LogFields = Record<string, string | number | boolean | null | undefined>;

function format(scope: string, message: string, fields?: LogFields): string {
  const parts = [`[kit.${scope}]`, clip(message)];
  if (fields) {
    for (const [k, v] of Object.entries(fields)) {
      if (v === undefined) continue;
      parts.push(`${k}=${clip(v)}`);
    }
  }
  return parts.join(' ');
}

/** console.log one safe line: `[kit.<scope>] <message> k=v ...`. */
export function logSafe(scope: string, message: string, fields?: LogFields): void {
  console.log(format(scope, message, fields));
}

/** console.warn one safe line, same format as logSafe. */
export function logWarn(scope: string, message: string, fields?: LogFields): void {
  console.warn(format(scope, message, fields));
}

/** console.error one safe line, same format as logSafe. */
export function logError(scope: string, message: string, fields?: LogFields): void {
  console.error(format(scope, message, fields));
}

/**
 * True in tests and local development (NODE_ENV test or development, VITEST set, or
 * KIT_STRICT=1). Problems that must never pass silently, such as a spend-cap write that failed,
 * throw there and only log an error in production.
 */
export function isStrictMode(env: Record<string, string | undefined> = process.env): boolean {
  const nodeEnv = (env.NODE_ENV ?? '').toLowerCase();
  return nodeEnv === 'test' || nodeEnv === 'development' || Boolean(env.VITEST) || env.KIT_STRICT === '1';
}
