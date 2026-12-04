// Jira Service Management REST calls for the seeder (contract C13, design section 7). Pure HTTP.
// Deleting a request and reading or deleting a comment go through the platform issue API in
// jira.ts, because the JSM API has no delete.
import { route } from '@forge/api';
import type { RequestFields } from '../types';
import { jiraAs, type Caller } from './jira';

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

function failed(what: string, status: number): Error {
  return new Error(`seed: ${what} failed (status ${status})`);
}

// Why 50: the page size the servicedesk list accepts without a cap surprise; one page covers any
// demo site, and the loop below follows isLastPage for the rest.
const PAGE_SIZE = 50;
// Why 300: long enough for JSM's "Please provide a value for required field '<label>'" with a
// long label, short enough to keep a log line readable.
const ERROR_TEXT_MAX = 300;

/** Map a project key to its service desk id by reading the service desk list (not a search). */
export async function getServiceDeskId(projectKey: string): Promise<string> {
  for (let start = 0; ; start += PAGE_SIZE) {
    const r = await jiraAs('app').requestJira(route`/rest/servicedeskapi/servicedesk?start=${start}&limit=${PAGE_SIZE}`, {
      headers: { Accept: 'application/json' },
    });
    if (r.status !== 200) throw failed('list service desks', r.status);
    const page = (await r.json()) as { values?: { id?: unknown; projectKey?: unknown }[]; isLastPage?: boolean };
    const values = page.values ?? [];
    const hit = values.find((v) => v.projectKey === projectKey);
    if (hit && (typeof hit.id === 'string' || typeof hit.id === 'number')) return String(hit.id);
    if (page.isLastPage !== false || values.length === 0) throw new Error('seed: no service desk for that project key');
  }
}

export async function createRequest(serviceDeskId: string, fields: RequestFields): Promise<string> {
  const requestFieldValues: Record<string, unknown> = { ...(fields.extra ?? {}), summary: fields.summary };
  if (fields.description !== undefined) requestFieldValues.description = fields.description;
  const payload: Record<string, unknown> = { serviceDeskId, requestTypeId: fields.requestTypeId, requestFieldValues };
  if (fields.raiseOnBehalfOf) payload.raiseOnBehalfOf = fields.raiseOnBehalfOf;
  const r = await jiraAs('app').requestJira(route`/rest/servicedeskapi/request`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  if (r.status !== 200 && r.status !== 201) {
    // JSM names the missing field only in errorMessage (live, 2026-12-04: the external template's
    // request type needs a description, though its field list marks only summary as required).
    const reply = (await r.json().catch(() => null)) as { errorMessage?: unknown } | null;
    const why = typeof reply?.errorMessage === 'string' ? `: ${reply.errorMessage.slice(0, ERROR_TEXT_MAX)}` : '';
    throw new Error(`seed: create request failed (status ${r.status})${why}`);
  }
  const body = (await r.json().catch(() => null)) as { issueId?: unknown } | null;
  if (!body || (typeof body.issueId !== 'string' && typeof body.issueId !== 'number')) throw new Error('seed: create request reply had no issueId');
  return String(body.issueId);
}

export async function requestExists(issueId: string): Promise<boolean> {
  const r = await jiraAs('app').requestJira(route`/rest/servicedeskapi/request/${issueId}`, { headers: { Accept: 'application/json' } });
  if (r.status === 200) return true;
  if (r.status === 404) return false;
  throw failed('check request', r.status);
}

/** A comment on a JSM request: only `body` and `public` are accepted, and the caller is the author. */
export async function createRequestComment(requestId: string, body: string, isPublic: boolean, caller: Caller): Promise<string> {
  const r = await jiraAs(caller).requestJira(route`/rest/servicedeskapi/request/${requestId}/comment`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ body, public: isPublic }),
  });
  if (r.status !== 200 && r.status !== 201) throw failed('create request comment', r.status);
  const reply = (await r.json().catch(() => null)) as { id?: unknown } | null;
  if (!reply || (typeof reply.id !== 'string' && typeof reply.id !== 'number')) throw new Error('seed: create request comment reply had no id');
  return String(reply.id);
}
