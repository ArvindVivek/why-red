// Cause → Teamwork Graph Document (design 6.3). Pure: no Forge import, so tests build and check every Document.
// One `atlassian:document` per cause; no Build or Test objects (design 6, "why this is the bonus").
import type { types } from '@forge/teamwork-graph';
import { BRAND } from '../brand';
import type { Cause } from '../contracts';
import { nextStepFor } from '../engine/nextStep';
import { KIND_COPY } from '../kindCopy';

export const OBJECT_TYPE = 'atlassian:document';
/** Design 6.3: plain text of at most 2,000 characters, so Rovo shows a summary and never a log. */
export const DOCUMENT_TEXT_MAX = 2000;
/** Design 6.3: the most recent 50 work items whose runs hit the cause are linked to its Document. */
export const LINKED_WORK_ITEMS_MAX = 50;
/** The text lists fewer than it links, so one busy cause cannot crowd the rest of its text out. */
export const LISTED_WORK_ITEMS_MAX = 20;
/** One error line, cut at this length, so the text never carries more than the line itself. */
export const ERROR_LINE_MAX = 300;
/** setObjects takes at most 500 associations per object (design 6.1). */
const ASSOCIATIONS_MAX = 500;

type DocumentCategory = NonNullable<types.DocumentObject['atlassian:document']['type']['category']>;
/** SC1 (2026-12-04): the upper-case category from the typings was accepted and indexed. */
const CATEGORY: DocumentCategory = 'DOCUMENT';
/**
 * SC1 admin half passed with ATLASSIAN_WORKSPACE (found in Rovo Search, click opened the work item). The
 * non-admin check is still pending; if a second user cannot find the Document, switch to 'EVERYONE'.
 */
const PRINCIPAL = 'ATLASSIAN_WORKSPACE';

export interface DocumentInput {
  cause: Cause;
  /** The cause's cleaned error line (already redacted at ingest). Empty when no failure row is left. */
  errorLine: string;
  /** Work item keys whose runs hit this cause, newest first. */
  workItems: string[];
  /** Jira site base URL, for example https://acme.atlassian.net. */
  jiraBase: string;
  /** The Why Red app page, the link for a cause with no Jira issue. */
  appPageUrl: string;
}

export function documentId(causeId: string): string {
  return `${BRAND.documentIdPrefix}${causeId}`;
}

/** The cause id inside a Document id, or null for an id that is not ours. */
export function causeIdOf(docId: string): string | null {
  return docId.startsWith(BRAND.documentIdPrefix) ? docId.slice(BRAND.documentIdPrefix.length) || null : null;
}

function day(iso: string): string {
  return iso.slice(0, 10);
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function statusLine(c: Cause): string {
  if (c.state === 'fixed' || c.fixedSha) return c.fixedSha ? `Fixed on main at commit ${c.fixedSha.slice(0, 7)}` : 'Fixed on main';
  if (c.state === 'quiet') return `Quiet since ${day(c.updatedAt)}`;
  return 'Active';
}

function jiraLine(c: Cause): string {
  if (c.jiraKey) return c.jiraKey;
  return c.kind === 'outside_outage' ? 'No issue (outside outage, shown as a banner)' : 'No issue yet';
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** Linked keys: the cause's own issue first, then work items, no repeats, at most 500. */
export function linkedKeys(c: Cause, workItems: string[]): string[] {
  const keys = [c.jiraKey, ...workItems.slice(0, LINKED_WORK_ITEMS_MAX)].filter((k): k is string => Boolean(k));
  return [...new Set(keys)].slice(0, ASSOCIATIONS_MAX);
}

/** Design 6.3 text: no log excerpts and no names of people; the search words are in the title or error line. */
export function documentText(input: DocumentInput): string {
  const c = input.cause;
  const copy = KIND_COPY[c.kind];
  const listed = [...new Set(input.workItems)].slice(0, LISTED_WORK_ITEMS_MAX);
  const lines = [
    `${BRAND.displayName}: ${c.title}`,
    `Status: ${statusLine(c)}`,
    `Kind: ${copy.label} (${copy.meaning})`,
    c.kindEvidence ? `Why: ${c.kindEvidence}` : null,
    `Seen: ${plural(c.failureCount, 'failure', 'failures')} in ${plural(c.repoCount, 'repo', 'repos')} `
      + `on ${plural(c.dayCount, 'day', 'days')}, first ${day(c.firstSeenAt)}`,
    `Jira: ${jiraLine(c)}`,
    input.errorLine ? `Error: ${clip(input.errorLine.replace(/\s+/g, ' ').trim(), ERROR_LINE_MAX)}` : null,
    listed.length > 0 ? `Affected work items: ${listed.join(', ')}` : null,
    `What to do: ${nextStepFor({ verdict: 'not_yours' }, c, { sha7: '', errorLine: '', passedSameSha: false })}`,
  ];
  return clip(lines.filter((l): l is string => l !== null).join('\n'), DOCUMENT_TEXT_MAX);
}

export function documentUrl(input: Pick<DocumentInput, 'cause' | 'jiraBase' | 'appPageUrl'>): string {
  const base = input.jiraBase.replace(/\/+$/, '');
  return input.cause.jiraKey ? `${base}/browse/${input.cause.jiraKey}` : input.appPageUrl;
}

export function toDocument(input: DocumentInput): types.DocumentObject {
  const c = input.cause;
  const keys = linkedKeys(c, input.workItems);
  return {
    schemaVersion: '1.0',
    id: documentId(c.id),                     // stable; never regenerated, so a retry overwrites, never duplicates
    updateSequenceNumber: c.version,          // sc_cause.version, bumped on every change (design 6, depth 2)
    displayName: c.title,
    url: documentUrl(input),
    createdAt: c.firstSeenAt,
    lastUpdatedAt: c.updatedAt,
    permissions: [{ accessControls: [{ principals: [{ type: PRINCIPAL }] }] }],
    // SC1: the array form of `set` (the installed typings) was accepted.
    ...(keys.length > 0
      ? { associations: { lastUpdatedAt: c.updatedAt, set: [{ associationType: 'issueIdOrKeys', values: keys }] } }
      : {}),
    'atlassian:document': {
      type: { category: CATEGORY, mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text: documentText(input) },
    },
  } as types.DocumentObject;
}
