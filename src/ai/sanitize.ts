// Guardrails around the model (design 5): what goes in is capped and escaped, what comes out is re-validated.
// A rejected answer returns null and the caller falls back to the rules version.
import type { CauseKind, CauseSummary } from '../contracts';
import { ERROR_LINE_MAX, FRAMES_MAX } from '../engine/constants';
import { AI_EXCERPT_MAX_CHARS, AI_MAX_EXCERPTS, AI_REASON_MAX, AI_TITLE_MAX } from './prompts';

/** Redacted frames are short paths; 300 characters keeps a deep path whole but stops one runaway line. */
export const AI_FRAME_MAX_CHARS = 300;

// ---- Output: titles and reasons ----

const NEWLINE = /[\r\n\u2028\u2029]/;
// Any scheme, or a www. host. Bare domains are allowed: Jira does not link them and "registry.npmjs.org" is useful.
const URL_LIKE = /[a-z][a-z0-9+.-]*:\/\/|\bwww\./i;
// Any @ (mention, email, or an npm scope like @types/node): a rules title is a safe fallback, a stray mention is not.
const MENTION = /@/;
// An HTML or XML tag start, a markdown link, or a backtick. Backticks are rejected because the rules title owns
// the one place a title may carry code formatting, and the prompt forbids quotes.
const MARKUP = /<\/?[a-z!?]|\[[^\]]*\]\([^)]*\)|`/i;
// eslint-disable-next-line no-control-regex -- other control characters (NUL, ESC) never belong in a title
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/;

function sanitizeText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  // The newline check runs on the raw answer: a model that returns several lines is not following the prompt.
  if (NEWLINE.test(raw) || CONTROL.test(raw)) return null;
  if (URL_LIKE.test(raw) || MENTION.test(raw) || MARKUP.test(raw)) return null;
  const text = raw.replace(/\s+/g, ' ').trim();
  if (text === '') return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Title: trimmed, whitespace collapsed, cut to 80 characters; null when it must be rejected. */
export function sanitizeTitle(raw: unknown): string | null {
  return sanitizeText(raw, AI_TITLE_MAX);
}

/** Reason: same rules, cut to 160 characters. */
export function sanitizeReason(raw: unknown): string | null {
  return sanitizeText(raw, AI_REASON_MAX);
}

// ---- Input: capped and escaped ----

/** A log can contain "</failure>"; swapping the angle brackets means data can never close or open a tag. */
export function escapeData(s: string): string {
  return s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Cuts to `max` characters without leaving half of an "&lt;" at the end. */
function cut(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max).replace(/&[a-z]{0,2}$/, '');
}

function oneLine(s: string, max: number): string {
  return cut(escapeData(s.replace(/\s+/g, ' ').trim()), max);
}

/**
 * The body of one summary: the error line, the top 3 frames and at most 2 excerpts of 2 KB or less (design 5).
 * Caps apply to the escaped text, so the model never receives more than the cap.
 */
export function buildInput(summary: CauseSummary, errorLabel: 'error' | 'errors' = 'error'): string {
  const lines = [`${errorLabel}: ${oneLine(summary.errorLine, ERROR_LINE_MAX)}`];
  const frames = summary.frames.slice(0, FRAMES_MAX).map((f) => oneLine(f, AI_FRAME_MAX_CHARS));
  lines.push(`frames: ${frames.join(' | ')}`);
  for (const excerpt of summary.excerpts.slice(0, AI_MAX_EXCERPTS)) {
    lines.push(`excerpt: ${cut(escapeData(excerpt.trim()), AI_EXCERPT_MAX_CHARS)}`);
  }
  return lines.join('\n');
}

/** The user message for sc.sameCause: two <failure> blocks. */
export function buildPairInput(a: CauseSummary, b: CauseSummary): string {
  return `<failure id="a">${buildInput(a)}</failure>\n<failure id="b">${buildInput(b)}</failure>`;
}

/** The user message for sc.nameCause: one <cause> block. kind and repoCount are closed values, never log text. */
export function buildNameInput(c: CauseSummary & { kind: CauseKind; repoCount: number }): string {
  const repos = Number.isFinite(c.repoCount) ? Math.max(0, Math.trunc(c.repoCount)) : 0;
  const kind = escapeData(String(c.kind)).replace(/"/g, '');
  return `<cause kind="${kind}" repos="${repos}">${buildInput(c, 'errors')}</cause>`;
}
