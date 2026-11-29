import api, { asUser, route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { graph, type types } from '@forge/teamwork-graph';
import { logShape } from './log';
import { DEFAULT_SWITCHES, type Switches } from './switches';

const CONNECTION_KEY = 'sc1:connection';
const CONNECTION_EVENTS_KEY = 'sc1:connection-events';
const SWITCHES_KEY = 'sc1:switches';
const DOCS_KEY = 'sc1:docs';
const OBJECT_TYPE = 'atlassian:document';
// Tagging every write with this property is what lets deleteObjectsByProperties find the spike's objects.
const SPIKE_PROPERTY = { spike: 'sc1' };
export const DEFAULT_DOC_ID = 'sc1-doc-1';
// The package does not re-export DocumentCategory, so take it from the Document type itself.
type DocumentCategory = NonNullable<types.DocumentObject['atlassian:document']['type']['category']>;
// Design 6.7 gives the production graph read 2 s; the spike records whether a call would have missed that.
const PRODUCTION_READ_BUDGET_MS = 2000;

export interface ConnectionRecord {
  action: string;
  name: string;
  connectionId: string;
  receivedAt: string;
  configProperties?: unknown;
}

export interface DocRecord {
  docId: string;
  title: string;
  word: string;
  issueKey: string;
  createdAt: string;
  writtenAt: string;
  updateSequenceNumber: number;
  switches: Switches;
  accepted: boolean | null;
}

export interface ConnectionChangeRequest {
  action: 'CREATED' | 'UPDATED' | 'DELETED';
  name: string;
  connectionId: string;
  configProperties?: unknown;
}

function errorShape(e: unknown): { name: string; message: string } {
  return e instanceof Error ? { name: e.name, message: e.message } : { name: 'unknown', message: String(e) };
}

// ---------- connection ----------

export async function recordConnectionChange(req: ConnectionChangeRequest): Promise<{ success: boolean }> {
  const receivedAt = new Date().toISOString();
  // VERIFY in SC1: the payload shape (design 6.1 says action, name, connectionId, configProperties?).
  await logShape('onConnectionChange request', req);
  try {
    const record: ConnectionRecord = {
      action: req.action,
      name: req.name,
      connectionId: req.connectionId,
      receivedAt,
      configProperties: req.configProperties,
    };
    const events = (await kvs.get<ConnectionRecord[]>(CONNECTION_EVENTS_KEY)) ?? [];
    await kvs.set(CONNECTION_EVENTS_KEY, [record, ...events].slice(0, 10));
    if (req.action === 'DELETED') await kvs.delete(CONNECTION_KEY);
    else await kvs.set(CONNECTION_KEY, record);
    // VERIFY in SC1: whether the platform reads this return value at all.
    return { success: true };
  } catch (e) {
    await logShape('onConnectionChange failed', errorShape(e));
    return { success: false };
  }
}

export async function getConnection(): Promise<ConnectionRecord | undefined> {
  return kvs.get<ConnectionRecord>(CONNECTION_KEY);
}

// ---------- switches and status ----------

export async function getSwitches(): Promise<Switches> {
  return { ...DEFAULT_SWITCHES, ...((await kvs.get<Switches>(SWITCHES_KEY)) ?? {}) };
}

export async function saveSwitches(s: Switches): Promise<Switches> {
  await kvs.set(SWITCHES_KEY, s);
  await logShape('switches saved', s);
  return s;
}

export async function getStatus() {
  return {
    connection: (await getConnection()) ?? null,
    connectionEvents: (await kvs.get<ConnectionRecord[]>(CONNECTION_EVENTS_KEY)) ?? [],
    switches: await getSwitches(),
    docs: (await kvs.get<Record<string, DocRecord>>(DOCS_KEY)) ?? {},
  };
}

// ---------- write one Document ----------

export interface WriteInput {
  issueKey: string;
  word?: string;
  title?: string;
  docId?: string;
  removed?: boolean;
}

async function jiraJson(path: ReturnType<typeof route>): Promise<{ status: number; body: unknown }> {
  const res = await api.asApp().requestJira(path, { headers: { Accept: 'application/json' } });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // keep the text body
  }
  return { status: res.status, body };
}

function buildDocument(
  input: { docId: string; title: string; text: string; url: string; issueKey: string; createdAt: string },
  usn: number,
  s: Switches,
): types.DocumentObject {
  const now = new Date().toISOString();
  const association: types.AssociationObject = { associationType: 'issueIdOrKeys', values: [input.issueKey] };
  // VERIFY in SC1: array (the installed typings) or a single object (the docs page example).
  const associations = (
    s.associations === 'array'
      ? { lastUpdatedAt: now, set: [association] }
      : { lastUpdatedAt: now, set: association }
  ) as types.Associations;
  return {
    schemaVersion: '1.0',
    id: input.docId,
    updateSequenceNumber: usn,
    displayName: input.title,
    url: input.url,
    createdAt: input.createdAt,
    lastUpdatedAt: now,
    // VERIFY in SC1: ATLASSIAN_WORKSPACE or EVERYONE; tested with a second, non-admin user.
    permissions: [{ accessControls: [{ principals: [{ type: s.principal }] }] }],
    associations,
    'atlassian:document': {
      // VERIFY in SC1: 'DOCUMENT' (typings) or 'document' (design 6.3); a cast keeps the lower-case variant.
      type: { category: s.category as DocumentCategory, mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text: input.text },
    },
  };
}

export async function writeDocument(input: WriteInput, s: Switches) {
  const connection = await getConnection();
  if (!connection) return { ok: false, reason: 'No connection yet. Do the admin Connect click first (README step 4).' };
  const issueKey = input.issueKey.trim().toUpperCase();
  const docId = input.docId?.trim() || DEFAULT_DOC_ID;

  const issue = await jiraJson(route`/rest/api/3/issue/${issueKey}?fields=summary`);
  await logShape('jira issue lookup', { status: issue.status, issueKey });
  if (issue.status !== 200) {
    return { ok: false, reason: `Jira work item ${issueKey} not found (HTTP ${issue.status}).` };
  }
  const summary = (issue.body as { fields?: { summary?: string } }).fields?.summary ?? '';
  const server = await jiraJson(route`/rest/api/3/serverInfo`);
  const baseUrl = String((server.body as { baseUrl?: string }).baseUrl ?? '').replace(/\/$/, '');

  const docs = (await kvs.get<Record<string, DocRecord>>(DOCS_KEY)) ?? {};
  const previous = docs[docId];
  // A rewrite keeps the old word, so the search check never chases a word that was replaced.
  const word = input.word?.trim() || previous?.word || `sc1word${Date.now().toString(36)}`;
  const baseTitle = input.title?.trim() || previous?.title.replace(/ \(removed\)$/, '') || `SC1 spike document ${word}`;
  const title = input.removed ? `${baseTitle} (removed)` : baseTitle;
  const createdAt = previous?.createdAt ?? new Date().toISOString();
  // Date.now() always increases between two writes, which is all updateSequenceNumber needs here.
  const usn = Math.max(Date.now(), (previous?.updateSequenceNumber ?? 0) + 1);
  const text = input.removed
    ? 'This Same Cause spike document was removed.'
    : [
        'Same Cause spike SC1 document.',
        `Unique word: ${word}`,
        `Linked work item: ${issueKey} ${summary}`.trim(),
        `Written ${new Date().toISOString()} with principal ${s.principal}, associations as ${s.associations}.`,
      ].join('\n');

  const doc = buildDocument({ docId, title, text, url: `${baseUrl}/browse/${issueKey}`, issueKey, createdAt }, usn, s);
  const request = { objects: [doc], connectionId: connection.connectionId, properties: SPIKE_PROPERTY };
  await logShape('setObjects request', request);
  const t0 = Date.now();
  let response: types.BulkObjectResponse | null = null;
  try {
    response = await graph.setObjects(request);
    await logShape('setObjects response', { ms: Date.now() - t0, response });
  } catch (e) {
    await logShape('setObjects threw', { ms: Date.now() - t0, error: errorShape(e) });
  }
  const accepted = response ? (response.results?.accepted?.length ?? 0) > 0 : null;
  docs[docId] = {
    docId,
    title,
    word,
    issueKey,
    createdAt,
    writtenAt: new Date().toISOString(),
    updateSequenceNumber: usn,
    switches: s,
    accepted,
  };
  await kvs.set(DOCS_KEY, docs);
  return { ok: response?.success === true && accepted === true, doc: docs[docId], response };
}

// ---------- read back and delete ----------

export async function indexStatus(docId: string) {
  const connection = await getConnection();
  if (!connection) return { ok: false, reason: 'No connection yet.' };
  const externalId = docId || DEFAULT_DOC_ID;
  const request = { objectType: OBJECT_TYPE, externalId, connectionId: connection.connectionId };
  const out: Record<string, unknown> = {};
  try {
    // INDEXED / NOT_INDEXED here is the direct check for ECO-1679 (indexing stuck at 0 objects).
    out.indexStatus = await graph.getObjectIndexStatusByExternalId(request);
  } catch (e) {
    out.indexStatus = { threw: errorShape(e) };
  }
  try {
    out.object = await graph.getObjectByExternalId(request);
  } catch (e) {
    out.object = { threw: errorShape(e) };
  }
  await logShape('index status and object', { request, ...out });
  return { ok: true, ...out };
}

export async function deleteDocument(docId: string, s: Switches) {
  const connection = await getConnection();
  if (!connection) return { ok: false, reason: 'No connection yet.' };
  const id = docId || DEFAULT_DOC_ID;
  const t0 = Date.now();
  let response: unknown;
  try {
    if (s.deleteFn === 'byExternalId') {
      const request = { objectType: OBJECT_TYPE, externalIds: [id], connectionId: connection.connectionId };
      await logShape('deleteObjectsByExternalId request', request);
      response = await graph.deleteObjectsByExternalId(request);
    } else if (s.deleteFn === 'byProperties') {
      const request = { properties: SPIKE_PROPERTY, objectType: OBJECT_TYPE, connectionId: connection.connectionId };
      await logShape('deleteObjectsByProperties request', request);
      response = await graph.deleteObjectsByProperties(request);
    } else {
      const docs = (await kvs.get<Record<string, DocRecord>>(DOCS_KEY)) ?? {};
      const prev = docs[id];
      if (!prev) return { ok: false, reason: `No record of ${id}; write it first.` };
      response = await writeDocument({ issueKey: prev.issueKey, docId: id, removed: true }, s);
    }
  } catch (e) {
    response = { threw: errorShape(e) };
  }
  await logShape(`delete (${s.deleteFn}) response`, { ms: Date.now() - t0, response });
  const after = await indexStatus(id);
  return { ok: true, deleteFn: s.deleteFn, response, after };
}

// ---------- design 6.7: one graph read, as the user ----------

// VERIFY in SC1 (NOT CHECKED): field name from a community post; the fragment type name is a guess.
// Operation names must be `<company>_<operation>`.
const TEAMWORK_GRAPH_QUERY = `query samecause_linkedPullRequests($id: ID!) {
  graphStore {
    jiraWorkItemLinkedExternalPullRequests(id: $id, first: 10) {
      edges {
        node {
          id
          data {
            __typename
            ... on ExternalPullRequest { displayName createdAt url sourceBranch { name } }
          }
        }
      }
    }
  }
}`;

// VERIFY in SC1: the older Atlassian GraphQL gateway relation, asked only for ids and type names so it cannot
// fail on a guessed field. If it returns nodes, paste a `custom` query for that type to get the created time.
const AGG_GRAPH_STORE_QUERY = `query samecause_issuePrs($id: ID!) {
  graphStore {
    issueAssociatedPr(id: $id, first: 10) {
      edges { node { id data { __typename } } }
    }
  }
}`;

interface ReadSummary {
  outcome: 'data' | 'empty list' | 'errors' | 'no data';
  edgeCount: number;
  createdTimes: string[];
  branches: string[];
}

function summarize(body: unknown): ReadSummary {
  const summary: ReadSummary = { outcome: 'no data', edgeCount: 0, createdTimes: [], branches: [] };
  let sawList = false;
  const walk = (v: unknown, key: string): void => {
    if (Array.isArray(v)) {
      if (key === 'edges' || key === 'nodes') {
        sawList = true;
        summary.edgeCount += v.length;
      }
      v.forEach((item) => walk(item, ''));
    } else if (v && typeof v === 'object') {
      for (const [k, child] of Object.entries(v as Record<string, unknown>)) {
        if (/^(created|createdAt|createdDate|createdTime|openedAt)$/i.test(k) && typeof child === 'string') {
          summary.createdTimes.push(child);
        }
        if (k === 'sourceBranch' && child && typeof child === 'object') {
          const name = (child as { name?: unknown }).name;
          if (typeof name === 'string') summary.branches.push(name);
        }
        walk(child, k);
      }
    }
  };
  const b = body as { data?: unknown; errors?: unknown[] } | null;
  walk(b?.data, 'data');
  if (Array.isArray(b?.errors) && b.errors.length > 0) summary.outcome = 'errors';
  else if (summary.edgeCount > 0) summary.outcome = 'data';
  else if (sawList) summary.outcome = 'empty list';
  return summary;
}

export interface GraphReadInput {
  issueKey: string;
  customQuery?: string;
  customVariables?: string;
  customOperationName?: string;
}

export async function graphRead(input: GraphReadInput, s: Switches, cloudId: string) {
  const issueKey = input.issueKey.trim().toUpperCase();
  // The lookup runs as the user too, so a user without access to the work item gets nothing at all.
  const res = await asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`);
  if (res.status !== 200) return { ok: false, reason: `Jira work item ${issueKey} not found (HTTP ${res.status}).` };
  const issueId = String(((await res.json()) as { id?: string }).id ?? '');
  // VERIFY in SC1: the id format the graph field takes (an issue ARI is the most likely).
  const issueAri = `ari:cloud:jira:${cloudId}:issue/${issueId}`;

  let query = TEAMWORK_GRAPH_QUERY;
  let operationName = 'samecause_linkedPullRequests';
  let variables: Record<string, unknown> = { id: issueAri };
  if (s.graphQuery === 'aggGraphStore') {
    query = AGG_GRAPH_STORE_QUERY;
    operationName = 'samecause_issuePrs';
  } else if (s.graphQuery === 'custom') {
    if (!input.customQuery?.trim()) return { ok: false, reason: 'Paste a query first.' };
    query = input.customQuery;
    operationName = input.customOperationName?.trim() || '';
    try {
      variables = input.customVariables?.trim() ? JSON.parse(input.customVariables) : { id: issueAri };
    } catch {
      return { ok: false, reason: 'The variables box is not valid JSON.' };
    }
  }
  await logShape(`graph read request (${s.graphQuery})`, { query, variables, operationName, issueKey, issueAri });

  const t0 = Date.now();
  let status = 0;
  let body: unknown;
  try {
    const gql =
      s.graphQuery === 'aggGraphStore'
        ? await asUser().requestGraph(query, variables)
        : // VERIFY in SC1: requestTeamworkGraph(query, variables, operationName) is the 8.5.1 typing; the read
          // API is early access (NOT CHECKED), so a 403 here may mean the site or app is not enrolled.
          await asUser().requestTeamworkGraph(query, variables, operationName || undefined);
    status = gql.status;
    const text = await gql.text();
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  } catch (e) {
    body = { threw: errorShape(e) };
  }
  const ms = Date.now() - t0;
  const summary = summarize(body);
  const overProductionBudget = ms > PRODUCTION_READ_BUDGET_MS;
  const result = { ok: true, mode: s.graphQuery, status, ms, overProductionBudget, summary, body };
  await logShape(`graph read response (${s.graphQuery})`, result);
  return result;
}
