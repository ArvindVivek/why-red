// Safe logging (contract C9, CLAUDE.md rule 2). Every kit log line goes through logSafe or
// logWarn, which clip each value and redact anything that looks like an Anthropic key.
// Callers pass only metadata (ids, counts, codes, model names), never prompt or answer text.

import {
  InternalServerError,
  InvalidPushSettingsError,
  InvalidQueueNameError,
  InvocationLimitReachedError,
  JobDoesNotExistError,
  NoEventsToPushError,
  PartialSuccessError,
  PayloadTooBigError,
  RateLimitError,
  TooManyEventsError,
} from '@forge/events';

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
  else if (value instanceof Error) text = `${value.name}: ${scrubMessage(value.message)}`;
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

// Why 3: the throwing function and its two callers place a failure; deeper frames are the runtime.
const STACK_FRAMES = 3;

// Why 200: an error message explains a failure in its first sentence; past that it is mostly
// quoted data. Matches LOG_VALUE_MAX so the scrub, not the clip, decides what is kept.
export const ERROR_MESSAGE_MAX = 200;

const QUOTED = /'[^'\n]*'|"[^"\n]*"|`[^`\n]*`/g;

/**
 * An error message made safe to log: every quoted substring ('...', "..." or `...`) becomes '?',
 * then the text is cut to ERROR_MESSAGE_MAX. Quotes are where messages carry data (a duplicate
 * key's value, a field's text, a page title); the words around them name the failure. A lone
 * apostrophe ("can't ... won't") can swallow the words between: over-redaction is the safe direction.
 */
export function scrubMessage(text: string): string {
  const scrubbed = text.replace(QUOTED, "'?'");
  return scrubbed.length > ERROR_MESSAGE_MAX ? `${scrubbed.slice(0, ERROR_MESSAGE_MAX - 1)}…` : scrubbed;
}

export type ErrorLogFields = { error: string; code?: string; status?: number; at?: string; detail?: string };

export type ErrorFieldOptions = {
  /**
   * The call site wraps a Forge platform call (Forge SQL, a queue push). Even then only an error
   * positively identified as Forge SQL or @forge/events (isPlatformError) logs more than its name
   * and code. Default false.
   */
  trusted?: boolean;
};

// A code or name is logged only when it looks like an identifier: anything else could be data.
const TOKEN = /^[A-Z0-9_.-]{1,64}$/i;
// A kept stack line, after trimming: "at fn (dir/file:line:col)" or "at dir/file:line:col". The
// path must hold a "/" (every real frame does, node:internal/... included), so a message line
// such as "at secret:1:1" is still dropped.
const FRAME = /^at\s(?:.*\()?[^()]*\/[^/()]+:\d+:\d+\)?$/;

// @forge/events errors all extend an EventsError that the package does not export, and none
// sets a name (live they log as plain "Error"), so they are identified by class.
const EVENTS_ERRORS = [
  InvalidQueueNameError,
  TooManyEventsError,
  PayloadTooBigError,
  NoEventsToPushError,
  RateLimitError,
  PartialSuccessError,
  InternalServerError,
  JobDoesNotExistError,
  InvalidPushSettingsError,
  InvocationLimitReachedError,
];
// @forge/sql sets name 'ForgeSQLError' on its base class (ForgeSQLAPIError and the migration
// errors inherit it). Its live API errors also carry `context.debug` (see forgeSqlDebug).
const FORGE_SQL_NAMES = new Set(['ForgeSQLError', 'ForgeSQLAPIError']);

/** True for an error that came from Forge SQL or @forge/events, never from app code. */
export function isPlatformError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  if (EVENTS_ERRORS.some((C) => e instanceof C)) return true;
  return FORGE_SQL_NAMES.has(e.name) || forgeSqlDebug(e) !== undefined;
}

/**
 * Log fields for a caught error. By default (untrusted) only `error` (the name) and `code`: an
 * error from app code (a job step, stateFor, canViewJob, isAdmin) can quote anything in its
 * message or stack, so neither is logged. With `{ trusted: true }` at a Forge platform call site,
 * an error isPlatformError accepts also logs its scrubbed message in `error`
 * ("<name>: <message>"), the top stack frames in `at`, and in `detail` Forge SQL's MySQL code,
 * errno and scrubbed message from `context.debug`. Live on Forge those errors are named plain
 * "Error", so the name alone hid the cause (v0.1.1). Every value is then clipped and
 * key-redacted like any field.
 */
export function errorFields(e: unknown, opts: ErrorFieldOptions = {}): ErrorLogFields {
  const own = e && typeof e === 'object' ? (e as { name?: unknown; code?: unknown }) : undefined;
  const out: ErrorLogFields = { error: errorName(e) };
  if (own && typeof own.code === 'string' && TOKEN.test(own.code)) out.code = own.code;
  // v0.2.8: an HTTP status (KitHttpError) is a bare number, so it can carry no data.
  const status = own ? (own as { status?: unknown }).status : undefined;
  if (typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599) out.status = status;
  if (!opts.trusted || !(e instanceof Error) || !isPlatformError(e)) return out;
  if (e.message) out.error = `${out.error}: ${scrubMessage(e.message)}`;
  const at = frames(e.stack);
  if (at) out.at = at;
  const detail = platformDetail(e);
  if (detail) out.detail = detail;
  return out;
}

function errorName(e: unknown): string {
  if (e instanceof Error) return TOKEN.test(e.name) ? e.name : 'Error';
  if (e && typeof e === 'object') return 'object';
  return typeof e;
}

/**
 * The top stack frames, each "file:line:col" (bundle paths are long and say nothing). Only lines
 * that start with "at " and end in a position are kept: a multi-line message puts its later
 * lines into the stack too, before the frames.
 */
function frames(stack: string | undefined): string | undefined {
  const kept = (stack ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => FRAME.test(line))
    .slice(0, STACK_FRAMES)
    .map((line) => line.replace(/^at\s+/, '').replace(/(?:\(|^)[^()]*\/([^/()]+:\d+:\d+)\)?$/, '($1)'));
  return kept.length > 0 ? kept.join(' < ') : undefined;
}

function forgeSqlDebug(e: object): { code?: unknown; errno?: unknown; message?: unknown } | undefined {
  const context = (e as { context?: unknown }).context;
  const debug = context && typeof context === 'object' ? (context as { debug?: unknown }).debug : undefined;
  return debug && typeof debug === 'object' ? (debug as { code?: unknown; errno?: unknown; message?: unknown }) : undefined;
}

/**
 * Forge SQL's `context.debug` code, errno and scrubbed message, or a top-level numeric errno.
 * Nothing else is read: @forge/events `details` and any payload can hold anything. (A queue push
 * just after a deploy fails with InternalServerError "400 Bad Request" and a numeric errorCode,
 * so there is nothing more to log, 2026-12-04.)
 */
function platformDetail(e: Error): string | undefined {
  const debug = forgeSqlDebug(e);
  if (debug) {
    const parts: string[] = [];
    if (typeof debug.code === 'string' && TOKEN.test(debug.code)) parts.push(debug.code);
    if (typeof debug.errno === 'number') parts.push(String(debug.errno));
    if (typeof debug.message === 'string') parts.push(scrubMessage(debug.message));
    return parts.length > 0 ? parts.join(' ') : undefined;
  }
  const errno = (e as { errno?: unknown }).errno;
  return typeof errno === 'number' ? String(errno) : undefined;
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
