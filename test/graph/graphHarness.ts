// Shared fixtures for the graph tests: a map-backed KVS, a recording fake graph client, and cause/run builders.
import type { types } from '@forge/teamwork-graph';
import type { Cause, FailureRecord, RunRecord } from '../../src/contracts';
import type { SettingsKvs } from '../../src/settings';
import { CONNECTION_KEY } from '../../src/graph/connector';
import type { GraphClient, GraphSyncDeps } from '../../src/graph/sync';
import { memoryStore } from '../../src/store/memoryStore';

export function mapKvs(init: Record<string, unknown> = {}): SettingsKvs & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>(Object.entries(init));
  return {
    data,
    async get(k) { return structuredClone(data.get(k)); },
    async set(k, v) {
      if (v === null || v === undefined) throw new Error('KVS refuses null');
      data.set(k, structuredClone(v));
    },
    async delete(k) { data.delete(k); },
  };
}

export function cause(over: Partial<Cause> & { id: string }): Cause {
  return {
    kind: 'environment_change', kindEvidence: 'The runner image changed on 2026-03-03.', title: `Title ${over.id}`,
    titleSource: 'rules', state: 'open', jiraKey: null, firstSeenAt: '2026-03-04T09:10:00.000Z',
    updatedAt: '2026-03-04T10:00:00.000Z', firstBadSha: null, fixedSha: null, signatureHashes: [`sig-${over.id}`],
    joins: [], failureCount: 3, repoCount: 2, dayCount: 1, lastCommentEventAt: null, version: 1, simulated: false, ...over,
  };
}

export function run(id: string, over: Partial<RunRecord> = {}): RunRecord {
  return {
    id, idemKey: id, workItemKey: null, source: 'weekA', receivedAt: '2026-03-04T10:00:00.000Z', ci: 'github',
    repo: 'shop-web', branch: 'main', defaultBranch: 'main', sha: 'abc1234', job: 'build', attempt: 1, runId: id,
    runUrl: '', status: 'failed', startedAt: '2026-03-04T10:00:00.000Z', ...over,
  };
}

export function failure(id: string, runId: string, signatureHash: string, errorLine = 'Error: connect ECONNREFUSED 10.0.0.5:5432'): FailureRecord {
  return { id, runId, signatureHash, testName: null, errorLine, patternClass: 'network', frames: [], excerpt: 'SECRET EXCERPT LINE', };
}

type SetReq = Parameters<GraphClient['setObjects']>[0];
type SetRes = Awaited<ReturnType<GraphClient['setObjects']>>;

export function fakeGraph(answer: (req: SetReq, call: number) => SetRes | Promise<SetRes> = () => ({ success: true })) {
  const sets: SetReq[] = [];
  const deletes: { objectType: string; externalIds: string[]; connectionId: string }[] = [];
  let deleteOk = true;
  const client: GraphClient = {
    async setObjects(req) {
      sets.push(req);
      return answer(req, sets.length);
    },
    async deleteObjectsByExternalId(req) {
      deletes.push(req);
      return deleteOk ? { success: true } : { success: false, error: 'delete refused' };
    },
  };
  return { client, sets, deletes, failDeletes() { deleteOk = false; } };
}

export function rejectedFor(ids: string[]): SetRes {
  return {
    success: true,
    results: { rejected: ids.map((id) => ({ key: { entityId: { id: `why-red-${id}` } }, errors: [{ key: 'INVALID', message: 'bad' }] })) },
  };
}

export function connectedKvs(): ReturnType<typeof mapKvs> {
  return mapKvs({ [CONNECTION_KEY]: { connectionId: 'conn-1', name: 'Why Red causes', connectedAt: '2026-03-04T00:00:00.000Z' } });
}

export function harness(opts: { connected?: boolean; graph?: ReturnType<typeof fakeGraph> } = {}) {
  const store = memoryStore();
  const kv = opts.connected === false ? mapKvs() : connectedKvs();
  const graph = opts.graph ?? fakeGraph();
  const deps: GraphSyncDeps = {
    getStore: async () => store, kv, graph: async () => graph.client,
    jiraBase: async () => 'https://acme.atlassian.net',
    appPageUrl: (base) => `${base}/jira/apps/app-1/env-1`,
    // Every project is open here unless a test says otherwise; documents.test.ts pins the closed case.
    openProjects: async (keys) => new Set(keys),
    now: () => '2026-03-05T12:00:00.000Z',
  };
  return { store, kv, graph, deps };
}

export type Doc = types.DocumentObject;
