// Confluence REST calls for the seeder (contract C13, design section 7). Pure HTTP.
// Checked live on cg26-build (2026-12-04): space create and delete use the v1 endpoints
// (/wiki/rest/api/space); the space check and pages use v2 (/wiki/api/v2/spaces, /pages).
import { asApp, route } from '@forge/api';

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

function failed(what: string, status: number): Error {
  return new Error(`seed: ${what} failed (status ${status})`);
}

/** Creates a space and returns its key (the key is what pages and delete need). */
export async function createSpace(key: string, name: string): Promise<string> {
  const r = await asApp().requestConfluence(route`/wiki/rest/api/space`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ key, name }),
  });
  if (r.status !== 200 && r.status !== 201) throw failed('create space', r.status);
  return key;
}

/**
 * v2 lookup by key: an empty result means gone. Live (StillTrue, 2026-12-04) the v1
 * GET /wiki/rest/api/space/{key} answers 410 Gone when called as the app, so v0.1.1's ensureSpace
 * failed on every rerun.
 */
export async function spaceExists(key: string): Promise<boolean> {
  const r = await asApp().requestConfluence(route`/wiki/api/v2/spaces?keys=${key}`, { headers: { Accept: 'application/json' } });
  if (r.status === 404) return false;
  if (r.status !== 200) throw failed('check space', r.status);
  const body = (await r.json().catch(() => null)) as { results?: { key?: unknown }[] } | null;
  if (!body || !Array.isArray(body.results)) throw new Error('seed: check space reply had no results');
  return body.results.some((s) => s.key === key);
}

/** The delete is a long task on Confluence's side: 202 means accepted, which counts as removed. */
export async function deleteSpace(key: string): Promise<boolean> {
  const r = await asApp().requestConfluence(route`/wiki/rest/api/space/${key}`, { method: 'DELETE' });
  if ((r.status >= 200 && r.status < 300) || r.status === 404) return true;
  throw failed('delete space', r.status);
}

async function spaceIdFor(spaceKey: string): Promise<string> {
  const r = await asApp().requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}`, { headers: { Accept: 'application/json' } });
  if (r.status !== 200) throw failed('look up space', r.status);
  const body = (await r.json()) as { results?: { id?: unknown }[] };
  const id = body.results?.[0]?.id;
  if (typeof id !== 'string' && typeof id !== 'number') throw new Error('seed: space not found for that key');
  return String(id);
}

export async function createPage(spaceKey: string, title: string, bodyStorage: string): Promise<string> {
  const spaceId = await spaceIdFor(spaceKey);
  const r = await asApp().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ spaceId, status: 'current', title, body: { representation: 'storage', value: bodyStorage } }),
  });
  if (r.status !== 200 && r.status !== 201) throw failed('create page', r.status);
  const body = (await r.json().catch(() => null)) as { id?: unknown } | null;
  if (!body || (typeof body.id !== 'string' && typeof body.id !== 'number')) throw new Error('seed: create page reply had no id');
  return String(body.id);
}

/** A page in the trash still answers 200, so its status decides. */
export async function pageExists(id: string): Promise<boolean> {
  const r = await asApp().requestConfluence(route`/wiki/api/v2/pages/${id}`, { headers: { Accept: 'application/json' } });
  if (r.status === 404) return false;
  if (r.status !== 200) throw failed('check page', r.status);
  const body = (await r.json().catch(() => null)) as { status?: unknown } | null;
  return body?.status !== 'trashed' && body?.status !== 'deleted';
}

export async function deletePage(id: string): Promise<boolean> {
  const r = await asApp().requestConfluence(route`/wiki/api/v2/pages/${id}`, { method: 'DELETE' });
  if ((r.status >= 200 && r.status < 300) || r.status === 404) return true;
  throw failed('delete page', r.status);
}
