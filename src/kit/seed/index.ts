// Seeder (contract C13, design section 7). Every object the kit creates is recorded in
// kit_seed_object under the current seed tag, so removeAll deletes only our own objects and never
// searches for anything (CLAUDE.md rule 6).
import { now } from '../internal/clock';
import { currentSeedTag } from '../internal/context';
import { newId } from '../internal/hash';
import { errorFields, logWarn } from '../internal/log';
import { isDuplicateKeyError } from '../internal/sql';
import type { IssueFields, RequestFields } from '../types';
import { need } from './modules';
import { modules } from './products';
import { seedStore, type SeedProduct, type SeedRow, type SeedType } from './store';

interface EnsureSpec {
  key: string;
  product: SeedProduct;
  type: SeedType;
  exists(objectId: string): Promise<boolean>;
  create(): Promise<string>;
  /** Deletes an object we just made and lost the race for. Returns nothing; errors are logged. */
  remove(objectId: string): Promise<unknown>;
  parentKey?: string;
  /** Runs when a recorded object turned out to be gone, before its row is replaced. */
  onStale?(row: SeedRow): Promise<void>;
  /** The comment's place under its parent, read right before the insert. */
  nextSeq?(): Promise<number>;
}

/** The shared find, verify, create, record flow (design section 7). */
async function ensure(spec: EnsureSpec): Promise<string> {
  const tag = currentSeedTag();
  const found = await seedStore.find(tag, spec.key);
  if (found) {
    if (await spec.exists(found.object_id)) return found.object_id;
    if (spec.onStale) await spec.onStale(found);
    await seedStore.deleteRow(tag, spec.key);
  }

  const objectId = await spec.create();
  const row: SeedRow = {
    id: newId(),
    seed_tag: tag,
    product: spec.product,
    type: spec.type,
    external_key: spec.key,
    object_id: objectId,
    parent_key: spec.parentKey ?? null,
    seq: spec.nextSeq ? await spec.nextSeq() : null,
    created_at: now(),
  };
  try {
    await seedStore.insert(row);
  } catch (e) {
    await discard(spec, objectId);
    if (!isDuplicateKeyError(e)) throw e;
    // Two clicks at once: the unique (seed_tag, external_key) key rejected us. The winner's
    // object stays; ours is already deleted.
    const winner = await seedStore.find(tag, spec.key);
    if (!winner) throw e;
    return winner.object_id;
  }
  return objectId;
}

async function discard(spec: EnsureSpec, objectId: string): Promise<void> {
  try {
    await spec.remove(objectId);
  } catch (e) {
    logWarn('seed', 'could not delete an object that lost a create race', { type: spec.type, objectId, ...errorFields(e) });
  }
}

/**
 * kit_seed_object stores only the object id, so the product key (project key, issue key) is
 * remembered per call: the create reply or the exists check hands it over, and a lost race falls
 * back to one more read of the winner's object.
 */
export async function ensureProject(
  key: string,
  name: string,
  type: 'software' | 'service_desk',
  leadAccountId: string,
): Promise<{ id: string; key: string }> {
  // Seeding runs in a job step, where asUser() fails (PROXY_ERR, live 2026-12-04), so the lead's
  // account id comes from the resolver (req.context.accountId) through the job payload.
  if (typeof leadAccountId !== 'string' || leadAccountId === '' || leadAccountId === 'undefined') {
    throw new Error('seed: ensureProject needs the lead account id (req.context.accountId from the resolver)');
  }
  const projects = need(modules, 'jiraProject', 'ensureProject');
  const keys = new Map<string, string>();
  const id = await ensure({
    key,
    product: type === 'service_desk' ? 'jsm' : 'jira',
    type: 'project',
    exists: async (objectId) => {
      const found = await projects.projectKeyOf(objectId, key);
      if (found !== null) keys.set(objectId, found);
      return found !== null;
    },
    // The project lead is the person who clicked (contract C13).
    create: async () => {
      const created = await projects.createProject(key, name, type, leadAccountId);
      keys.set(created.id, created.key);
      return created.id;
    },
    remove: projects.deleteProject,
  });
  return { id, key: keys.get(id) ?? (await projects.projectKeyOf(id, key)) ?? key };
}

export async function ensureIssue(externalKey: string, fields: IssueFields): Promise<{ id: string; key: string }> {
  const jira = need(modules, 'jira', 'ensureIssue');
  const keys = new Map<string, string>();
  const id = await ensure({
    key: externalKey,
    product: 'jira',
    type: 'issue',
    exists: async (objectId) => {
      const found = await jira.issueKeyOf(objectId);
      if (found !== null) keys.set(objectId, found);
      return found !== null;
    },
    create: async () => {
      const created = await jira.createIssue(fields);
      keys.set(created.id, created.key);
      return created.id;
    },
    remove: jira.deleteIssue,
  });
  const issueKey = keys.get(id) ?? (await jira.issueKeyOf(id));
  if (issueKey === null) throw new Error('seed: the issue that won the create race is gone');
  return { id, key: issueKey };
}

export async function ensureSpace(key: string, name: string): Promise<string> {
  const confluence = need(modules, 'confluence', 'ensureSpace');
  return ensure({
    key,
    product: 'confluence',
    type: 'space',
    exists: confluence.spaceExists,
    create: () => confluence.createSpace(key, name),
    remove: confluence.deleteSpace,
  });
}

export async function ensurePage(externalKey: string, spaceKey: string, title: string, bodyStorage: string): Promise<string> {
  const confluence = need(modules, 'confluence', 'ensurePage');
  return ensure({
    key: externalKey,
    product: 'confluence',
    type: 'page',
    exists: confluence.pageExists,
    create: () => confluence.createPage(spaceKey, title, bodyStorage),
    remove: confluence.deletePage,
  });
}

export async function ensureRequest(externalKey: string, serviceDeskId: string, fields: RequestFields): Promise<string> {
  const jsm = need(modules, 'jsm', 'ensureRequest');
  const jira = need(modules, 'jira', 'ensureRequest');
  return ensure({
    key: externalKey,
    product: 'jsm',
    type: 'request',
    exists: jsm.requestExists,
    create: () => jsm.createRequest(serviceDeskId, fields),
    // The JSM API cannot delete a request; the platform issue API can.
    remove: jira.deleteIssue,
  });
}

export async function getServiceDeskId(projectKey: string): Promise<string> {
  return need(modules, 'jsm', 'getServiceDeskId').getServiceDeskId(projectKey);
}

/**
 * A service desk to seed requests into: create (or reuse) the project `key` with the external JSM
 * template, and if that fails, fall back to the existing desk of `fallbackProjectKey` (a site whose
 * JSM refuses the template, or an app without project scopes). `created` says which one it is;
 * only a created project is removed by removeAll. An app that leaves out "seed/jira-project" (no
 * project scopes) goes straight to the fallback desk, with no failed create and no warning.
 */
export async function ensureServiceDesk(
  key: string,
  name: string,
  leadAccountId: string,
  fallbackProjectKey?: string,
): Promise<{ deskId: string; projectKey: string; created: boolean }> {
  const jsm = need(modules, 'jsm', 'ensureServiceDesk');
  const hasFallback = fallbackProjectKey !== undefined && fallbackProjectKey !== '';
  if (!modules.jiraProject && hasFallback) {
    return { deskId: await jsm.getServiceDeskId(fallbackProjectKey), projectKey: fallbackProjectKey, created: false };
  }
  try {
    const project = await ensureProject(key, name, 'service_desk', leadAccountId);
    return { deskId: await jsm.getServiceDeskId(project.key), projectKey: project.key, created: true };
  } catch (e) {
    if (fallbackProjectKey === undefined || fallbackProjectKey === '') throw e;
    logWarn('seed', 'service project create failed; using the existing desk', { fallbackProjectKey, ...errorFields(e) });
    return { deskId: await jsm.getServiceDeskId(fallbackProjectKey), projectKey: fallbackProjectKey, created: false };
  }
}

export async function ensureComment(
  externalKey: string,
  parentExternalKey: string,
  body: string,
  opts?: { visibility?: 'public' | 'internal'; as?: 'app' | 'user' },
): Promise<string> {
  const tag = currentSeedTag();
  const visibility = opts?.visibility ?? 'public';
  const caller = opts?.as === 'user' ? 'user' : 'app';
  const jira = need(modules, 'jira', 'ensureComment');

  const parent = await seedStore.find(tag, parentExternalKey);
  if (!parent || (parent.type !== 'issue' && parent.type !== 'request')) {
    throw new Error(`seed: ensureComment parent "${parentExternalKey}" is not a recorded issue or request`);
  }
  const onRequest = parent.type === 'request';
  if (!onRequest && visibility === 'internal') {
    throw new Error('seed: a comment on a plain Jira issue cannot be internal');
  }
  const parentId = parent.object_id;
  const jsm = onRequest ? need(modules, 'jsm', 'ensureComment on a request') : undefined;

  return ensure({
    key: externalKey,
    product: onRequest ? 'jsm' : 'jira',
    type: 'comment',
    parentKey: parentExternalKey,
    exists: (id) => jira.commentExists(parentId, id),
    create: () =>
      jsm
        ? jsm.createRequestComment(parentId, body, visibility === 'public', caller)
        : jira.createIssueComment(parentId, body, caller),
    remove: (id) => jira.deleteComment(parentId, id),
    // A comment is gone: delete the later seeded comments on this parent (object first, row
    // second) so that the caller's next calls recreate them after this one (keeps order).
    onStale: async (row) => {
      const later = (await seedStore.listChildren(tag, parentExternalKey)).filter((c) => (c.seq ?? 0) > (row.seq ?? 0));
      for (const c of later) {
        await jira.deleteComment(parentId, c.object_id);
        await seedStore.deleteRow(tag, c.external_key);
      }
    },
    nextSeq: async () => {
      const siblings = await seedStore.listChildren(tag, parentExternalKey);
      return siblings.reduce((max, c) => Math.max(max, c.seq ?? 0), 0) + 1;
    },
  });
}

// Comments first, then the things they sit on, then containers (contract C13).
const REMOVE_ORDER: SeedType[] = ['comment', 'request', 'issue', 'page', 'space', 'project'];

// A row whose module the app left out throws here; removeAll logs it and keeps the row.
async function removeObject(row: SeedRow, rows: SeedRow[]): Promise<boolean> {
  switch (row.type) {
    case 'comment': {
      const parent = rows.find((r) => r.external_key === row.parent_key);
      if (!parent) throw new Error('seed: comment row has no recorded parent');
      return need(modules, 'jira', 'removeAll').deleteComment(parent.object_id, row.object_id);
    }
    case 'request':
    case 'issue':
      return need(modules, 'jira', 'removeAll').deleteIssue(row.object_id);
    case 'page':
      return need(modules, 'confluence', 'removeAll').deletePage(row.object_id);
    case 'space':
      return need(modules, 'confluence', 'removeAll').deleteSpace(row.object_id);
    case 'project':
      return need(modules, 'jiraProject', 'removeAll').deleteProject(row.object_id);
  }
}

/** Deletes only the objects recorded under `seedTag`, never by search. A row goes only after its object is gone. */
export async function removeAll(seedTag: string): Promise<{ removed: number }> {
  const rows = await seedStore.listByTag(seedTag);
  let removed = 0;
  for (const type of REMOVE_ORDER) {
    for (const row of rows.filter((r) => r.type === type)) {
      try {
        if (await removeObject(row, rows)) {
          await seedStore.deleteRow(seedTag, row.external_key);
          removed++;
        }
      } catch (e) {
        // The row stays recorded, so a second click finishes the job.
        logWarn('seed', 'could not delete a seeded object', { type: row.type, objectId: row.object_id, ...errorFields(e) });
      }
    }
  }
  return { removed };
}
