// Shared REST helpers for the seeder's product modules (jira, jira-project, jsm, confluence).
// This file names no REST path, so it never adds a scope to forge lint's list: each path lives in
// the product module that an app may leave out with kit.config.json (v0.2.9, contract C15).
// Errors carry a status only, never a response body (CLAUDE.md rule 2).
import { asApp, asUser, type route } from '@forge/api';
import { currentJob } from '../internal/context';
import { KitHttpError } from '../internal/errors';

export type Caller = 'app' | 'user';
export type RoutePath = ReturnType<typeof route>;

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

export const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

export function failed(what: string, status: number): KitHttpError {
  return new KitHttpError(`seed: ${what} failed (status ${status})`, status);
}

export async function readId(response: { json(): Promise<unknown> }, what: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
  if (!body || (typeof body.id !== 'string' && typeof body.id !== 'number')) throw new Error(`seed: ${what} reply had no id`);
  return String(body.id);
}

/** The id and the key from a create reply (both projects and issues answer with both). */
export async function readIdAndKey(response: { json(): Promise<unknown> }, what: string): Promise<{ id: string; key: string }> {
  const body = (await response.json().catch(() => null)) as { id?: unknown; key?: unknown } | null;
  if (!body || (typeof body.id !== 'string' && typeof body.id !== 'number')) throw new Error(`seed: ${what} reply had no id`);
  if (typeof body.key !== 'string' || body.key === '') throw new Error(`seed: ${what} reply had no key`);
  return { id: String(body.id), key: body.key };
}

/** 200 means it exists, 404 means it is gone; anything else is an error (never recreate on a 500). */
export async function existsAt(path: RoutePath, what: string): Promise<boolean> {
  const r = await asApp().requestJira(path, { headers: { Accept: 'application/json' } });
  if (r.status === 200) return true;
  if (r.status === 404) return false;
  throw failed(`check ${what}`, r.status);
}

/**
 * Read one object's key. 200 gives `key` from the reply (a reply with no key gives `fallbackKey`,
 * or throws when there is none), 404 gives null, anything else is an error (never recreate on a 500).
 */
export async function keyAt(path: RoutePath, what: string, fallbackKey?: string): Promise<string | null> {
  const r = await asApp().requestJira(path, { headers: { Accept: 'application/json' } });
  if (r.status === 404) return null;
  if (r.status !== 200) throw failed(`check ${what}`, r.status);
  const body = (await r.json().catch(() => null)) as { key?: unknown } | null;
  if (body && typeof body.key === 'string' && body.key !== '') return body.key;
  if (fallbackKey !== undefined) return fallbackKey;
  throw new Error(`seed: check ${what} reply had no key`);
}

/** A 2xx or a 404 both mean the object is gone. */
export async function deleteAt(path: RoutePath, what: string): Promise<boolean> {
  const r = await asApp().requestJira(path, { method: 'DELETE' });
  if ((r.status >= 200 && r.status < 300) || r.status === 404) return true;
  throw failed(`delete ${what}`, r.status);
}
