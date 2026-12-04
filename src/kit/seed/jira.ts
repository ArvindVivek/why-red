// Jira issue and comment REST calls for the seeder (contract C13, design section 7). Pure HTTP:
// this file knows nothing about kit_seed_object. Every path goes through `route` from @forge/api.
// An optional kit module (v0.2.9, "seed/jira"); requests and their comments also need it, because
// a JSM request is deleted and its comments read through the platform issue API.
import { asApp, route } from '@forge/api';
import { deleteAt, existsAt, failed, jiraAs, JSON_HEADERS, keyAt, readId, readIdAndKey, toAdf, type Caller } from './http';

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
