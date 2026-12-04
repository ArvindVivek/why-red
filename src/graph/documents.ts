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
 * Every site user can therefore read a Document, so it names issues only from open projects (openProjects).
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
  /**
   * Keys of the Jira projects known to be open to everyone on the site (src/graph/openProjects.ts). Every user on
   * the site can find a Document (PRINCIPAL below, and the connector does not copy Jira permissions), so issue keys
   * and the error line appear only when every project the cause touches is in this set. Unknown means left out.
   */
  openProjects: ReadonlySet<string>;
  /**
   * For each failure that carries the error line: the work item key of the run it came from, or null when that run
   * has no work item or is gone. The line appears only when every entry is a key in an open project.
   */
  errorLineWorkItems: (string | null)[];
  /** Raised when Documents already sent must be overwritten at the same cause version (sync.ts). Default 0. */
  epoch?: number;
}

/**
 * Bump whenever the rules for what a Document may hold change: the next sync then re-sends every cause, so Documents
 * written under the older rules are overwritten (sync.ts). 2: error lines need an open source work item (2026-12-04).
 * 3: a team-managed project whose issue security scheme has no levels counts as open (openProjects.ts).
 */
export const DOCUMENT_FORMAT = 3;
/** Cause versions stay far below this, so epoch * EPOCH_STEP + version always beats an older epoch's number. */
export const EPOCH_STEP = 1_000_000_000;

/** "SHOP-12" -> "SHOP". */
export function projectOf(issueKey: string): string {
  const i = issueKey.lastIndexOf('-');
  return i > 0 ? issueKey.slice(0, i) : issueKey;
}

/** The keys a Document may carry: only those in a project open to everyone. */
function shareable(keys: string[], open: ReadonlySet<string>): string[] {
  return keys.filter((k) => open.has(projectOf(k)));
}

/**
 * The error line comes from builds, so it may name what their projects hold. It is shown only when every failure
 * that carries it came from a run of a work item in an open project (a failure with no known project hides it), and
 * every other project the cause touches is open too.
 */
function errorLineShareable(input: DocumentInput): boolean {
  const open = (k: string): boolean => input.openProjects.has(projectOf(k));
  const sources = input.errorLineWorkItems;
  if (sources.length === 0 || !sources.every((k) => typeof k === 'string' && k !== '' && open(k))) return false;
  return [input.cause.jiraKey, ...input.workItems].filter((k): k is string => Boolean(k)).every(open);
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

function jiraLine(c: Cause, open: ReadonlySet<string>): string {
  if (c.jiraKey) return open.has(projectOf(c.jiraKey)) ? c.jiraKey : 'Filed (open Why Red to see the issue)';
  return c.kind === 'outside_outage' ? 'No issue (outside outage, shown as a banner)' : 'No issue yet';
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** The design 4.5 next step; an issue in a project not open to everyone becomes "the Jira issue". */
function nextStep(c: Cause, open: ReadonlySet<string>): string {
  const text = nextStepFor({ verdict: 'not_yours' }, c, { sha7: '', errorLine: '', passedSameSha: false });
  return c.jiraKey && !open.has(projectOf(c.jiraKey)) ? text.split(c.jiraKey).join('the Jira issue') : text;
}

/** Linked keys: the cause's own issue first, then work items, no repeats, at most 500, only from open projects. */
export function linkedKeys(c: Cause, workItems: string[], open: ReadonlySet<string>): string[] {
  const keys = [c.jiraKey, ...workItems.slice(0, LINKED_WORK_ITEMS_MAX)].filter((k): k is string => Boolean(k));
  return shareable([...new Set(keys)], open).slice(0, ASSOCIATIONS_MAX);
}

/** Design 6.3 text: no log excerpts and no names of people; the search words are in the title or error line. */
export function documentText(input: DocumentInput): string {
  const c = input.cause;
  const copy = KIND_COPY[c.kind];
  const listed = shareable([...new Set(input.workItems)], input.openProjects).slice(0, LISTED_WORK_ITEMS_MAX);
  const errorLine = errorLineShareable(input) ? input.errorLine : '';
  const lines = [
    `${BRAND.displayName}: ${c.title}`,
    `Status: ${statusLine(c)}`,
    `Kind: ${copy.label} (${copy.meaning})`,
    c.kindEvidence ? `Why: ${c.kindEvidence}` : null,
    `Seen: ${plural(c.failureCount, 'failure', 'failures')} in ${plural(c.repoCount, 'repo', 'repos')} `
      + `on ${plural(c.dayCount, 'day', 'days')}, first ${day(c.firstSeenAt)}`,
    `Jira: ${jiraLine(c, input.openProjects)}`,
    errorLine ? `Error: ${clip(errorLine.replace(/\s+/g, ' ').trim(), ERROR_LINE_MAX)}` : null,
    listed.length > 0 ? `Affected work items: ${listed.join(', ')}` : null,
    `What to do: ${nextStep(c, input.openProjects)}`,
  ];
  return clip(lines.filter((l): l is string => l !== null).join('\n'), DOCUMENT_TEXT_MAX);
}

/** The issue's page when its project is open to everyone, else the app page (whose links are filtered per viewer). */
export function documentUrl(input: Pick<DocumentInput, 'cause' | 'jiraBase' | 'appPageUrl' | 'openProjects'>): string {
  const base = input.jiraBase.replace(/\/+$/, '');
  const key = input.cause.jiraKey;
  return key && input.openProjects.has(projectOf(key)) ? `${base}/browse/${key}` : input.appPageUrl;
}

export function toDocument(input: DocumentInput): types.DocumentObject {
  const c = input.cause;
  const keys = linkedKeys(c, input.workItems, input.openProjects);
  return {
    schemaVersion: '1.0',
    id: documentId(c.id),                     // stable; never regenerated, so a retry overwrites, never duplicates
    // sc_cause.version, bumped on every change (design 6, depth 2); the epoch lifts it when a re-send must overwrite.
    updateSequenceNumber: (input.epoch ?? 0) * EPOCH_STEP + c.version,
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
