import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { STATES, type FetchEntry, type FetchLog, type FieldWrite, type IssueState, type StateName } from './states';

const FIELD_KEY = 'sc2-build-check';
// 20 entries cover one session of expand, collapse and reload tries on one issue.
const HISTORY_SIZE = 20;

const stateKey = (issueKey: string) => `sc2:issue:${issueKey}`;
const fetchKey = (issueKey: string) => `sc2:fetches:${issueKey}`;

export async function getState(issueKey: string): Promise<IssueState | undefined> {
  return kvs.get<IssueState>(stateKey(issueKey));
}

/** Called by dynamicProperties: records that Jira asked, and how long after the last change. */
export async function recordFetch(issueKey: string, state: IssueState | undefined): Promise<FetchLog> {
  const now = new Date();
  const prev = await kvs.get<FetchLog>(fetchKey(issueKey));
  const entry: FetchEntry = {
    at: now.toISOString(),
    state: state?.state ?? 'none',
    msSinceChange: state ? now.getTime() - Date.parse(state.changedAt) : null,
  };
  const log: FetchLog = {
    count: (prev?.count ?? 0) + 1,
    first: prev?.first ?? entry.at,
    last: entry.at,
    history: [entry, ...(prev?.history ?? [])].slice(0, HISTORY_SIZE),
  };
  await kvs.set(fetchKey(issueKey), log);
  return log;
}

export async function getFetchLog(issueKey: string): Promise<FetchLog | null> {
  return (await kvs.get<FetchLog>(fetchKey(issueKey))) ?? null;
}

export async function resetIssue(issueKey: string): Promise<void> {
  await kvs.delete(stateKey(issueKey));
  await kvs.delete(fetchKey(issueKey));
}

async function findFieldId(): Promise<string | null> {
  const cached = await kvs.get<string>('sc2:fieldId');
  if (cached) return cached;
  const res = await api.asApp().requestJira(route`/rest/api/3/field`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const fields = (await res.json()) as { id: string; name: string; schema?: { custom?: string } }[];
  // VERIFY in SC2: a Forge field's schema.custom ends with `/static/<field key>`; the name is the fallback match.
  const field =
    fields.find((f) => f.schema?.custom?.endsWith(`/static/${FIELD_KEY}`)) ??
    fields.find((f) => f.name === 'SC2 Build check');
  console.log('[sc2] field lookup', JSON.stringify(field ?? null));
  if (!field) return null;
  await kvs.set('sc2:fieldId', field.id);
  return field.id;
}

/** Fallback B: the same text in the read-only custom field. Empty text for the "no builds" state. */
async function writeField(issueKey: string, text: string): Promise<FieldWrite> {
  const fieldId = await findFieldId();
  if (!fieldId) return { method: 'none', status: 0, fieldId: null, detail: 'field not found' };
  const issueRes = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`);
  if (!issueRes.ok) return { method: 'none', status: issueRes.status, fieldId, detail: 'work item not found' };
  const issueId = Number(((await issueRes.json()) as { id: string }).id);
  // VERIFY in SC2: the app-only endpoint for read-only app fields; body { updates: [{ issueIds, value }] }.
  const res = await api.asApp().requestJira(route`/rest/api/3/app/field/${fieldId}/value`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ updates: [{ issueIds: [issueId], value: text || null }] }),
  });
  if (res.ok) return { method: 'appField', status: res.status, fieldId };
  const firstDetail = (await res.text()).slice(0, 300);
  // Fallback: a plain issue edit as the app. It may be refused for a read-only field; the log says which.
  const edit = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ fields: { [fieldId]: text || null } }),
  });
  const detail = `appField ${res.status}: ${firstDetail}; issueEdit: ${(await edit.text()).slice(0, 300)}`;
  return { method: 'issueEdit', status: edit.status, fieldId, detail };
}

export async function setState(issueKey: string, state: StateName, via: IssueState['via']): Promise<IssueState> {
  // The lozenge's data changes first, so changedAt (and the lag the fetch log reports) excludes the field write.
  const record: IssueState = { state, changedAt: new Date().toISOString(), via, field: null };
  await kvs.set(stateKey(issueKey), record);
  try {
    record.field = await writeField(issueKey, STATES[state]?.label ?? '');
  } catch (e) {
    record.field = { method: 'none', status: 0, fieldId: null, detail: e instanceof Error ? e.message : String(e) };
  }
  await kvs.set(stateKey(issueKey), record);
  console.log('[sc2] state set', JSON.stringify({ issueKey, ...record }));
  return record;
}
