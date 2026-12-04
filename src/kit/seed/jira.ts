// Jira REST calls for the seeder (contract C13, design section 7). Pure HTTP: this file knows
// nothing about kit_seed_object. Every path goes through `route` from @forge/api. Errors carry a
// status only, never a response body (CLAUDE.md rule 2).
import { asApp, asUser, route } from '@forge/api';
import { currentJob } from '../internal/context';

export type Caller = 'app' | 'user';

// Template keys per project type. Live on cg26-build (2026-12-04): the software template works.
// The documented service template (simplified-it-service-management, v0.1.1) answers 400 "The
// project template specified does not exist"; simplified-external-service-desk is the one that
// creates a JSM project over REST there (On Notice). See docs/spikes.md for the desk lookup.
export const SOFTWARE_TEMPLATE = 'com.pyxis.greenhopper.jira:gh-simplified-agility-kanban';
export const SERVICE_DESK_TEMPLATE = 'com.atlassian.servicedesk:simplified-external-service-desk';

/**
 * asUser() has no user inside a job step (a queue consumer): live it fails with PROXY_ERR even with
 * the right scopes (Pass Muster, 2026-12-04). So a 'user' call inside a job throws a clear error
 * at once instead of a proxy failure deep in the request.
 */
export function jiraAs(caller: Caller) {
  if (caller !== 'user') return asApp();
  if (currentJob()) throw new Error('seed: a comment as the user cannot be made inside a job step; seed it as the app');
  return asUser();
}

/** Plain text to Atlassian Document Format: one paragraph per line; blank lines are dropped. */
export function toAdf(text: string): Record<string, unknown> {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  const content = (lines.length > 0 ? lines : ['']).map((line) =>
    line === '' ? { type: 'paragraph', content: [] } : { type: 'paragraph', content: [{ type: 'text', text: line }] },
  );
  return { type: 'doc', version: 1, content };
}

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

async function readId(response: { json(): Promise<unknown> }, what: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
  if (!body || (typeof body.id !== 'string' && typeof body.id !== 'number')) throw new Error(`seed: ${what} reply had no id`);
  return String(body.id);
}

/** The id and the key from a create reply (both projects and issues answer with both). */
async function readIdAndKey(response: { json(): Promise<unknown> }, what: string): Promise<{ id: string; key: string }> {
  const body = (await response.json().catch(() => null)) as { id?: unknown; key?: unknown } | null;
  if (!body || (typeof body.id !== 'string' && typeof body.id !== 'number')) throw new Error(`seed: ${what} reply had no id`);
  if (typeof body.key !== 'string' || body.key === '') throw new Error(`seed: ${what} reply had no key`);
  return { id: String(body.id), key: body.key };
}

function failed(what: string, status: number): Error {
  return new Error(`seed: ${what} failed (status ${status})`);
}

/** 200 means it exists, 404 means it is gone; anything else is an error (never recreate on a 500). */
async function existsAt(path: ReturnType<typeof route>, what: string): Promise<boolean> {
  const r = await asApp().requestJira(path, { headers: { Accept: 'application/json' } });
  if (r.status === 200) return true;
  if (r.status === 404) return false;
  throw failed(`check ${what}`, r.status);
}

/**
 * Read one object's key. 200 gives `key` from the reply (a reply with no key gives `fallbackKey`,
 * or throws when there is none), 404 gives null, anything else is an error (never recreate on a 500).
 */
async function keyAt(path: ReturnType<typeof route>, what: string, fallbackKey?: string): Promise<string | null> {
  const r = await asApp().requestJira(path, { headers: { Accept: 'application/json' } });
  if (r.status === 404) return null;
  if (r.status !== 200) throw failed(`check ${what}`, r.status);
  const body = (await r.json().catch(() => null)) as { key?: unknown } | null;
  if (body && typeof body.key === 'string' && body.key !== '') return body.key;
  if (fallbackKey !== undefined) return fallbackKey;
  throw new Error(`seed: check ${what} reply had no key`);
}

/** A 2xx or a 404 both mean the object is gone. */
async function deleteAt(path: ReturnType<typeof route>, what: string): Promise<boolean> {
  const r = await asApp().requestJira(path, { method: 'DELETE' });
  if ((r.status >= 200 && r.status < 300) || r.status === 404) return true;
  throw failed(`delete ${what}`, r.status);
}

// ---- projects ----

export async function createProject(
  key: string,
  name: string,
  type: 'software' | 'service_desk',
  leadAccountId: string,
): Promise<{ id: string; key: string }> {
  const r = await asApp().requestJira(route`/rest/api/3/project`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      key,
      name,
      projectTypeKey: type,
      projectTemplateKey: type === 'software' ? SOFTWARE_TEMPLATE : SERVICE_DESK_TEMPLATE,
      leadAccountId,
      assigneeType: 'PROJECT_LEAD',
    }),
  });
  if (r.status !== 200 && r.status !== 201) throw failed('create project', r.status);
  return readIdAndKey(r, 'create project');
}

/** The project's key, or null when the project is gone. `fallbackKey` is used if the reply omits it. */
export function projectKeyOf(id: string, fallbackKey: string): Promise<string | null> {
  return keyAt(route`/rest/api/3/project/${id}`, 'project', fallbackKey);
}

/** enableUndo=false skips the Jira trash, so the key is free for the next seed (C13, C16). */
export function deleteProject(id: string): Promise<boolean> {
  return deleteAt(route`/rest/api/3/project/${id}?enableUndo=false`, 'project');
}

// ---- issues ----

export async function createIssue(fields: {
  projectKey: string;
  issueType: string;
  summary: string;
  description?: string;
  labels?: string[];
  extra?: Record<string, unknown>;
}): Promise<{ id: string; key: string }> {
  const body: Record<string, unknown> = {
    ...(fields.extra ?? {}),
    project: { key: fields.projectKey },
    issuetype: { name: fields.issueType },
    summary: fields.summary,
  };
  if (fields.description !== undefined) body.description = toAdf(fields.description);
  if (fields.labels) body.labels = fields.labels;
  const r = await asApp().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ fields: body }),
  });
  if (r.status !== 200 && r.status !== 201) throw failed('create issue', r.status);
  return readIdAndKey(r, 'create issue');
}

/** The issue key (for example DZ-12), or null when the issue is gone. */
export function issueKeyOf(id: string): Promise<string | null> {
  return keyAt(route`/rest/api/3/issue/${id}?fields=summary`, 'issue');
}

export function deleteIssue(id: string): Promise<boolean> {
  return deleteAt(route`/rest/api/3/issue/${id}?deleteSubtasks=true`, 'issue');
}

// ---- comments (issues and JSM requests both live here for read and delete) ----

/** A comment on a plain Jira issue: ADF body to the platform comment endpoint. */
export async function createIssueComment(issueId: string, text: string, caller: Caller): Promise<string> {
  const r = await jiraAs(caller).requestJira(route`/rest/api/3/issue/${issueId}/comment`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ body: toAdf(text) }),
  });
  if (r.status !== 200 && r.status !== 201) throw failed('create comment', r.status);
  return readId(r, 'create comment');
}

export function commentExists(issueId: string, commentId: string): Promise<boolean> {
  return existsAt(route`/rest/api/3/issue/${issueId}/comment/${commentId}`, 'comment');
}

/** The JSM API has no comment delete, so every seeded comment goes through the platform API. */
export function deleteComment(issueId: string, commentId: string): Promise<boolean> {
  return deleteAt(route`/rest/api/3/issue/${issueId}/comment/${commentId}`, 'comment');
}
