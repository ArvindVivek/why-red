// sc.graphSync (design 6.4): the outbox from sc_cause to the Teamwork Graph. A cause is queued while its
// `version` is above `graph_synced_version`. With no connection nothing is sent and every cause stays queued.
// Each run also deletes the Documents of causes that are gone (removed with the sample data, or merged into
// another cause), so the graph never keeps stale demo causes. The graph client is injected for tests.
import type { types } from '@forge/teamwork-graph';
import type { Cause, RunRecord, Store } from '../contracts';
import { kit } from '../kitAdapter';
import type { Overview } from '../resolverContracts';
import type { SettingsKvs } from '../settings';
import { GRAPH_STATE_KEY, readConnection } from './connector';
import { DOCUMENT_FORMAT, OBJECT_TYPE, causeIdOf, documentId, projectOf, toDocument } from './documents';

export const GRAPH_SYNC_JOB = 'sc.graphSync';
/** setObjects takes 1 to 100 objects per request (design 6.1); deletes use the same batch size. */
export const BATCH_MAX = 100;
/** One run sends at most this many batches (1,000 causes); the five-minute sweep starts another for the rest. */
export const MAX_BATCHES_PER_RUN = 10;
/** Design 6.4: a cause the graph refused is retried hourly, not on every five-minute sweep. */
export const ERROR_RETRY_MS = 3_600_000;
/** While one sync runs, a second request gets the same job back (the kit retires the key once it ends). */
export const SYNC_IDEM_KEY = 'graph:sync';

type EntityId = Record<string, string>;
export interface GraphClient {
  setObjects(req: { objects: types.DocumentObject[]; connectionId: string }): Promise<{
    success: boolean;
    results?: { accepted?: { entityId: EntityId }[]; rejected?: { key: { entityId: EntityId }; errors: { message: string; key: string }[] }[] };
    error?: string;
  }>;
  deleteObjectsByExternalId(req: { objectType: string; externalIds: string[]; connectionId: string }): Promise<{ success: boolean; error?: string }>;
}

export interface GraphState {
  /** Cause ids whose Document is in the graph, so a removed cause's Document can be deleted. */
  ids: string[];
  /** Cause ids the graph refused or whose batch failed; the card says "Search sync failed". */
  errorIds: string[];
  lastSyncAt?: string;
  lastErrorAt?: string;
  /** documents.ts DOCUMENT_FORMAT the sent Documents were written under; absent means before formats existed. */
  format?: number;
  /** Lifts every Document's sequence number, so a forced re-send overwrites at the same cause version. */
  epoch?: number;
  /** Projects found open when Documents were sent; the hourly sweep re-checks them (graphSweep). */
  openProjects?: string[];
}

export interface GraphSyncDeps {
  getStore(): Promise<Store>;
  kv: SettingsKvs;
  graph(): Promise<GraphClient>;
  jiraBase(): Promise<string>;
  appPageUrl(jiraBase: string): string;
  /** The subset of these project keys open to everyone (src/graph/openProjects.ts). Absent: none is, so no keys. */
  openProjects?(projectKeys: string[]): Promise<Set<string>>;
  now?: () => string;
}

export interface GraphSyncResult {
  connected: boolean;
  sent: number; accepted: number; rejected: number; deleted: number;
  /** Batches whose call threw or failed as a whole; the job retries the step once for these. */
  failedBatches: number;
  /** True when causes are still queued after this run's batch limit. */
  more: boolean;
}

const NOT_CONNECTED: GraphSyncResult = { connected: false, sent: 0, accepted: 0, rejected: 0, deleted: 0, failedBatches: 0, more: false };

export async function readGraphState(kv: SettingsKvs): Promise<GraphState> {
  const v = (await kv.get(GRAPH_STATE_KEY)) as Partial<GraphState> | undefined | null;
  const ids = (x: unknown): string[] => (Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string') : []);
  return {
    ids: ids(v?.ids), errorIds: ids(v?.errorIds),
    ...(typeof v?.lastSyncAt === 'string' ? { lastSyncAt: v.lastSyncAt } : {}),
    ...(typeof v?.lastErrorAt === 'string' ? { lastErrorAt: v.lastErrorAt } : {}),
    ...(typeof v?.format === 'number' ? { format: v.format } : {}),
    ...(typeof v?.epoch === 'number' && Number.isInteger(v.epoch) && v.epoch > 0 ? { epoch: v.epoch } : {}),
    ...(Array.isArray(v?.openProjects) ? { openProjects: ids(v.openProjects) } : {}),
  };
}

/** The projects in `before` that `checker` no longer proves open. A checker that throws drops them all. */
async function droppedProjects(before: string[], checker: ((keys: string[]) => Promise<Set<string>>) | undefined): Promise<string[]> {
  if (before.length === 0) return [];
  let still = new Set<string>();
  try {
    if (checker) still = await checker(before);
  } catch (e) {
    console.error(`graph sync: could not re-check open projects, so they count as closed: ${errorText(e)}`);
  }
  return before.filter((p) => !still.has(p));
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** A cause merged into an older one keeps an empty row (pipeline.ts); it is not a cause and gets no Document. */
function isLive(c: Cause): boolean {
  return c.signatureHashes.length > 0;
}

/**
 * Work items whose runs hit the cause, newest run first, no repeats; the error line; and, for every failure that
 * carries that line, the work item of its run (null when the run has none or is gone), so documents.ts can hide it.
 */
async function workItemsOf(store: Store, causeId: string, runsById: Map<string, RunRecord>): Promise<{
  errorLine: string; workItems: string[]; errorLineWorkItems: (string | null)[];
}> {
  const failures = await store.failures({ causeId });
  const runs = [...new Set(failures.map((f) => f.runId))]
    .map((id) => runsById.get(id))
    .filter((r): r is RunRecord => r !== undefined)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const workItems = [...new Set(runs.map((r) => r.workItemKey).filter((k): k is string => Boolean(k)))];
  const errorLine = failures[0]?.errorLine ?? '';
  const errorLineWorkItems = failures.filter((f) => f.errorLine === errorLine)
    .map((f) => runsById.get(f.runId)?.workItemKey || null);
  return { errorLine, workItems, errorLineWorkItems };
}

function rejectedCauseIds(res: Awaited<ReturnType<GraphClient['setObjects']>>): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of res.results?.rejected ?? []) {
    // The entity id's key name is not documented; any value that is one of our Document ids names the cause.
    const causeId = Object.values(r.key?.entityId ?? {}).map(causeIdOf).find((id): id is string => id !== null);
    if (causeId) out.set(causeId, r.errors.map((e) => `${e.key}: ${e.message}`).join('; '));
  }
  return out;
}

export async function syncGraph(deps: GraphSyncDeps, opts: { recheckOpen?: boolean } = {}): Promise<GraphSyncResult> {
  const conn = await readConnection(deps.kv);
  if (!conn) return NOT_CONNECTED;
  const now = (deps.now ?? (() => new Date().toISOString()))();
  const store = await deps.getStore();
  const state = await readGraphState(deps.kv);
  // Documents sent under older rules, or naming a project no longer proven open, may hold what they now must not:
  // re-queue every cause (one SQL write) and lift the sequence number so the graph takes the overwrite.
  let resend = state.format !== DOCUMENT_FORMAT;
  if (opts.recheckOpen) {
    const dropped = await droppedProjects(state.openProjects ?? [], deps.openProjects);
    if (dropped.length > 0) {
      resend = true;
      state.openProjects = (state.openProjects ?? []).filter((p) => !dropped.includes(p));
    }
  }
  if (resend) {
    await store.resetGraphSync();
    state.format = DOCUMENT_FORMAT;
    state.epoch = (state.epoch ?? 0) + 1;
  }
  const epoch = state.epoch ?? 0;
  const [all, stale] = await Promise.all([store.causes(), store.causes({ staleGraph: true })]);
  const liveIds = new Set(all.filter(isLive).map((c) => c.id));
  const known = new Set(state.ids);
  const errorIds = new Set(state.errorIds.filter((id) => liveIds.has(id)));
  const graph = await deps.graph();
  const result: GraphSyncResult = { ...NOT_CONNECTED, connected: true };

  // Removed or merged causes: delete their Documents.
  for (const batch of chunks(state.ids.filter((id) => !liveIds.has(id)), BATCH_MAX)) {
    try {
      const res = await graph.deleteObjectsByExternalId({ objectType: OBJECT_TYPE, externalIds: batch.map(documentId), connectionId: conn.connectionId });
      if (!res.success) throw new Error(res.error ?? 'delete failed');
      for (const id of batch) known.delete(id);
      result.deleted += batch.length;
    } catch (e) {
      result.failedBatches += 1;
      console.error(`graph sync: deleting ${batch.length} Documents failed: ${errorText(e)}`);
    }
  }
  // A merged cause leaves the queue without a Document.
  for (const c of stale.filter((s) => !isLive(s))) await store.markGraphSynced(c.id, c.version);

  // Queued causes, the ones not failing first, so one bad cause never holds the rest back.
  const queued = stale.filter(isLive).sort((a, b) => Number(errorIds.has(a.id)) - Number(errorIds.has(b.id)));
  const batches = chunks(queued, BATCH_MAX);
  result.more = batches.length > MAX_BATCHES_PER_RUN;
  if (batches.length > 0) {
    const jiraBase = await deps.jiraBase();
    const appPageUrl = deps.appPageUrl(jiraBase);
    const runsById = new Map((await store.runs({})).map((r) => [r.id, r]));
    // Projects proven open to everyone, asked once per project per run; with no checker, none is (documents.ts).
    const open = new Set<string>();
    const asked = new Set<string>();
    for (const batch of batches.slice(0, MAX_BATCHES_PER_RUN)) {
      const inputs = await Promise.all(batch.map(async (cause) => ({ cause, ...(await workItemsOf(store, cause.id, runsById)) })));
      const unasked = [...new Set(inputs.flatMap((i) => [i.cause.jiraKey, ...i.workItems])
        .filter((k): k is string => Boolean(k)).map(projectOf))].filter((p) => !asked.has(p));
      if (unasked.length > 0 && deps.openProjects) for (const p of await deps.openProjects(unasked)) open.add(p);
      for (const p of unasked) asked.add(p);
      const objects = inputs.map((i) => toDocument({ ...i, jiraBase, appPageUrl, openProjects: open, epoch }));
      result.sent += batch.length;
      let res: Awaited<ReturnType<GraphClient['setObjects']>>;
      try {
        res = await graph.setObjects({ objects, connectionId: conn.connectionId });
      } catch (e) {
        res = { success: false, error: errorText(e) };
      }
      if (!res.success && !res.results) {
        result.failedBatches += 1;
        for (const c of batch) errorIds.add(c.id);
        state.lastErrorAt = now;
        console.error(`graph sync: setObjects failed for ${batch.length} causes: ${res.error ?? 'no reason given'}`);
        continue;
      }
      const rejected = rejectedCauseIds(res);
      for (const c of batch) {
        const why = rejected.get(c.id);
        if (why !== undefined) {
          result.rejected += 1;
          errorIds.add(c.id);
          state.lastErrorAt = now;
          console.error(`graph sync: cause ${c.id} rejected: ${why}`);
          continue;
        }
        // The version sent, not a newer one: a change made during this call stays queued for the next sync.
        await store.markGraphSynced(c.id, c.version);
        known.add(c.id);
        errorIds.delete(c.id);
        result.accepted += 1;
      }
    }
    // Kept as a union: a project found closed in this run stays listed, so the hourly sweep sees it drop and
    // re-sends the Documents that were written while it was open.
    state.openProjects = [...new Set([...(state.openProjects ?? []), ...open])].sort();
  }
  if (result.accepted > 0 || result.deleted > 0) state.lastSyncAt = now;
  await deps.kv.set(GRAPH_STATE_KEY, { ...state, ids: [...known].sort(), errorIds: [...errorIds].sort() });
  return result;
}

export interface GraphSyncPayload {
  backfill?: boolean;
  /** Set by the sweep when a project the sent Documents named is no longer proven open. */
  recheckOpen?: boolean;
}

export function registerGraphSync(deps: GraphSyncDeps): void {
  kit().defineJob<GraphSyncPayload, GraphSyncResult>(GRAPH_SYNC_JOB, [
    {
      name: 'Adding causes to Rovo search',
      async run(ctx) {
        await ctx.progress('Adding cause summaries to Rovo search.');
        const out = await syncGraph(deps, { recheckOpen: ctx.payload?.recheckOpen === true });
        // Design 6.4: a failed call is retried once by the kit; after that the cause shows "Search sync failed"
        // and the five-minute sweep retries it hourly.
        if (out.failedBatches > 0 && ctx.attempt === 1) throw new Error(`graph sync: ${out.failedBatches} batches failed`);
        return out;
      },
    },
  ]);
}

/** Starts a sync when connected; with no connection the causes wait and nothing is enqueued. Never throws. */
export async function requestGraphSync(kv: SettingsKvs, opts: { backfill?: boolean; connectionId?: string; recheckOpen?: boolean } = {}): Promise<void> {
  try {
    const conn = await readConnection(kv);
    if (!conn) return;
    const key = opts.backfill ? `graph:backfill:${opts.connectionId ?? conn.connectionId}` : SYNC_IDEM_KEY;
    const payload: GraphSyncPayload = { backfill: opts.backfill === true, ...(opts.recheckOpen ? { recheckOpen: true } : {}) };
    await kit().enqueue<GraphSyncPayload>(GRAPH_SYNC_JOB, payload, key);
  } catch (e) {
    console.error(`graph sync: could not start: ${errorText(e)}`);
  }
}

/**
 * The five-minute safety net: starts a sync when a cause is queued and not failing, when a sent cause is gone,
 * or, at most hourly, when only failing causes are left. Returns whether it started one.
 * Before any SQL read it also starts one when the Documents were written under older rules (DOCUMENT_FORMAT), and,
 * given `checkOpen`, when a project the sent Documents named is no longer proven open (Jira reads, no SQL).
 */
export async function graphSweep(
  store: Store, kv: SettingsKvs, nowMs: number = Date.now(), checkOpen?: (keys: string[]) => Promise<Set<string>>,
): Promise<boolean> {
  if (!(await readConnection(kv))) return false;
  const state = await readGraphState(kv);
  if (state.format !== DOCUMENT_FORMAT) {
    await requestGraphSync(kv);
    return true;
  }
  if (checkOpen && (await droppedProjects(state.openProjects ?? [], checkOpen)).length > 0) {
    await requestGraphSync(kv, { recheckOpen: true });
    return true;
  }
  const [all, stale] = await Promise.all([store.causes(), store.causes({ staleGraph: true })]);
  const liveIds = new Set(all.filter(isLive).map((c) => c.id));
  const failing = new Set(state.errorIds);
  const gone = state.ids.some((id) => !liveIds.has(id));
  const fresh = stale.some((c) => !isLive(c) || !failing.has(c.id));
  const lastError = Date.parse(state.lastErrorAt ?? '');
  const retryDue = stale.length > 0 && (Number.isNaN(lastError) || nowMs - lastError >= ERROR_RETRY_MS);
  if (!gone && !fresh && !retryDue) return false;
  await requestGraphSync(kv);
  return true;
}

/** The page's Connect card and each card's search line (resolverContracts Overview.connection). */
export async function graphStatus(store: Store, kv: SettingsKvs): Promise<{ connection: Overview['connection']; errorIds: Set<string> }> {
  const conn = await readConnection(kv);
  if (!conn) return { connection: { connected: false, synced: 0, total: 0 }, errorIds: new Set() };
  const state = await readGraphState(kv);
  const [all, stale] = await Promise.all([store.causes(), store.causes({ staleGraph: true })]);
  const live = all.filter(isLive);
  const staleLive = new Set(stale.filter(isLive).map((c) => c.id));
  return {
    connection: {
      connected: true, ...(conn.name ? { name: conn.name } : {}),
      synced: live.filter((c) => !staleLive.has(c.id)).length, total: live.length,
      ...(state.lastSyncAt ? { lastSyncAt: state.lastSyncAt } : {}),
    },
    errorIds: new Set(state.errorIds.filter((id) => staleLive.has(id))),
  };
}
