import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GRAPH_STATE_KEY } from '../../src/graph/connector';
import { DOCUMENT_FORMAT, EPOCH_STEP } from '../../src/graph/documents';
import {
  BATCH_MAX, ERROR_RETRY_MS, GRAPH_SYNC_JOB, MAX_BATCHES_PER_RUN, graphStatus, graphSweep, readGraphState,
  registerGraphSync, requestGraphSync, syncGraph,
} from '../../src/graph/sync';
import { setKitRuntime } from '../../src/kitAdapter';
import type { KitRuntime } from '../../src/kitAdapter';
import { makeFakeJobs } from '../jobs/fakeJobs';
import { cause, failure, fakeGraph, harness, rejectedFor, run } from './graphHarness';

let errSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => { errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { errSpy.mockRestore(); });

async function addCauses(store: ReturnType<typeof harness>['store'], n: number, prefix = 'c'): Promise<void> {
  for (let i = 0; i < n; i++) await store.upsertCause(cause({ id: `${prefix}${String(i).padStart(4, '0')}` }));
}

function useFakeJobs() {
  const fj = makeFakeJobs();
  setKitRuntime(fj.runtime as KitRuntime);
  return fj;
}

describe('syncGraph', () => {
  it('with no connection sends nothing and every cause stays queued', async () => {
    const h = harness({ connected: false });
    await addCauses(h.store, 3);
    expect(await syncGraph(h.deps)).toMatchObject({ connected: false, sent: 0 });
    expect(h.graph.sets).toHaveLength(0);
    expect(await h.store.causes({ staleGraph: true })).toHaveLength(3);
    expect(h.kv.data.has(GRAPH_STATE_KEY)).toBe(false);
  });

  it('sends queued causes, marks them synced and remembers their ids', async () => {
    const h = harness();
    await addCauses(h.store, 2);
    const out = await syncGraph(h.deps);
    expect(out).toMatchObject({ connected: true, sent: 2, accepted: 2, rejected: 0, more: false });
    expect(h.graph.sets[0].connectionId).toBe('conn-1');
    expect(h.graph.sets[0].objects.map((o) => o.id)).toEqual(['why-red-c0000', 'why-red-c0001']);
    expect(await h.store.causes({ staleGraph: true })).toHaveLength(0);
    expect(await readGraphState(h.kv)).toEqual({
      ids: ['c0000', 'c0001'], errorIds: [], lastSyncAt: '2026-03-05T12:00:00.000Z',
      format: DOCUMENT_FORMAT, epoch: 1, openProjects: [],
    });
    // Nothing queued: a second run sends nothing.
    expect((await syncGraph(h.deps)).sent).toBe(0);
  });

  it('sends batches of at most 100', async () => {
    const h = harness();
    await addCauses(h.store, 250);
    await syncGraph(h.deps);
    expect(h.graph.sets.map((s) => s.objects.length)).toEqual([100, 100, 50]);
    expect(Math.max(...h.graph.sets.map((s) => s.objects.length))).toBeLessThanOrEqual(BATCH_MAX);
  });

  it('stops after the per-run batch limit and says more are queued', async () => {
    const h = harness();
    await addCauses(h.store, BATCH_MAX * MAX_BATCHES_PER_RUN + 5);
    const out = await syncGraph(h.deps);
    expect(h.graph.sets).toHaveLength(MAX_BATCHES_PER_RUN);
    expect(out.more).toBe(true);
    expect(await h.store.causes({ staleGraph: true })).toHaveLength(5);
  });

  it('logs rejected objects, keeps them queued as failing, and a later run retries them', async () => {
    let refuse = true;
    const graph = fakeGraph(() => (refuse ? rejectedFor(['c0001']) : { success: true }));
    const h = harness({ graph });
    await addCauses(h.store, 3);
    const out = await syncGraph(h.deps);
    expect(out).toMatchObject({ sent: 3, accepted: 2, rejected: 1 });
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('cause c0001 rejected: INVALID: bad'));
    expect((await h.store.causes({ staleGraph: true })).map((c) => c.id)).toEqual(['c0001']);
    expect(await readGraphState(h.kv)).toMatchObject({ errorIds: ['c0001'], lastErrorAt: '2026-03-05T12:00:00.000Z' });
    refuse = false;
    expect(await syncGraph(h.deps)).toMatchObject({ sent: 1, accepted: 1 });
    expect(await h.store.causes({ staleGraph: true })).toHaveLength(0);
    expect((await readGraphState(h.kv)).errorIds).toEqual([]);
  });

  it('a batch that throws marks its causes failing and leaves them queued', async () => {
    const graph = fakeGraph(() => { throw new Error('503'); });
    const h = harness({ graph });
    await addCauses(h.store, 2);
    expect(await syncGraph(h.deps)).toMatchObject({ failedBatches: 1, accepted: 0 });
    expect(await h.store.causes({ staleGraph: true })).toHaveLength(2);
    expect((await readGraphState(h.kv)).errorIds).toEqual(['c0000', 'c0001']);
  });

  it('sends failing causes after the others', async () => {
    const h = harness();
    await addCauses(h.store, 2);
    await h.kv.set(GRAPH_STATE_KEY, { ids: [], errorIds: ['c0000'] });
    await syncGraph(h.deps);
    expect(h.graph.sets[0].objects.map((o) => o.id)).toEqual(['why-red-c0001', 'why-red-c0000']);
  });

  it('a change made during the call stays queued for the next sync', async () => {
    const h = harness();
    await addCauses(h.store, 1);
    h.graph.client.setObjects = async () => {
      await h.store.upsertCause(cause({ id: 'c0000', title: 'Renamed' }));
      return { success: true };
    };
    await syncGraph(h.deps);
    expect((await h.store.causes({ staleGraph: true })).map((c) => c.title)).toEqual(['Renamed']);
  });

  it('puts the error line and newest work items in the text, and never a log excerpt', async () => {
    const h = harness();
    await h.store.upsertCause(cause({ id: 'c1' }));
    await h.store.insertRun(run('r-old', { workItemKey: 'SHOP-1', startedAt: '2026-03-01T00:00:00.000Z' }));
    await h.store.insertRun(run('r-new', { workItemKey: 'SHOP-7', startedAt: '2026-03-04T00:00:00.000Z' }));
    await h.store.insertFailures([failure('f1', 'r-old', 'sig-c1'), failure('f2', 'r-new', 'sig-c1')]);
    await syncGraph(h.deps);
    const doc = h.graph.sets[0].objects[0];
    const text = doc['atlassian:document'].content.text ?? '';
    expect(text).toContain('Error: Error: connect ECONNREFUSED');
    expect(text).toContain('Affected work items: SHOP-7, SHOP-1');
    expect(text).not.toContain('SECRET EXCERPT LINE');
    expect(text.length).toBeLessThanOrEqual(2000);
  });

  it('leaves the error line out when a failure carrying it came from a run with no work item, or a gone run', async () => {
    const h = harness();
    await h.store.upsertCause(cause({ id: 'c1' }));
    await h.store.insertRun(run('r-keyed', { workItemKey: 'SHOP-1' }));
    await h.store.insertRun(run('r-bare'));
    await h.store.insertFailures([failure('f1', 'r-keyed', 'sig-c1'), failure('f2', 'r-bare', 'sig-c1')]);
    await h.store.upsertCause(cause({ id: 'c2' }));
    await h.store.insertFailures([failure('f3', 'r-gone', 'sig-c2')]);
    await syncGraph(h.deps);
    const texts = h.graph.sets[0].objects.map((o) => o['atlassian:document'].content.text ?? '');
    expect(texts[0]).toContain('Affected work items: SHOP-1');
    for (const t of texts) expect(t).not.toContain('ECONNREFUSED');
  });

  // Documents written before a rule change must not keep what the new rules hide (DOCUMENT_FORMAT).
  it('re-sends every cause, with a higher sequence number, when the Documents predate the current format', async () => {
    const h = harness();
    await addCauses(h.store, 2);
    for (const id of ['c0000', 'c0001']) await h.store.markGraphSynced(id, 1);
    await h.kv.set(GRAPH_STATE_KEY, { ids: ['c0000', 'c0001'], errorIds: [] }); // as 4.6.0 left it: no format
    expect(await syncGraph(h.deps)).toMatchObject({ sent: 2, accepted: 2 });
    expect(h.graph.sets[0].objects.map((o) => o.updateSequenceNumber)).toEqual([EPOCH_STEP + 1, EPOCH_STEP + 1]);
    expect(await readGraphState(h.kv)).toMatchObject({ format: DOCUMENT_FORMAT, epoch: 1 });
    expect((await syncGraph(h.deps)).sent).toBe(0);
  });

  it('on a re-check, re-sends every cause without the keys and error line of a project no longer open', async () => {
    const h = harness();
    await h.store.upsertCause(cause({ id: 'c1' }));
    await h.store.insertRun(run('r1', { workItemKey: 'HR-2' }));
    await h.store.insertFailures([failure('f1', 'r1', 'sig-c1')]);
    await syncGraph(h.deps);
    expect(h.graph.sets[0].objects[0]['atlassian:document'].content.text).toContain('HR-2');
    expect((await readGraphState(h.kv)).openProjects).toEqual(['HR']);
    h.deps.openProjects = async (keys) => new Set(keys.filter((k) => k !== 'HR'));
    // Without the re-check nothing is queued, so nothing is sent.
    expect((await syncGraph(h.deps)).sent).toBe(0);
    expect(await syncGraph(h.deps, { recheckOpen: true })).toMatchObject({ sent: 1, accepted: 1 });
    const doc = h.graph.sets[1].objects[0];
    expect(doc['atlassian:document'].content.text).not.toMatch(/HR-2|ECONNREFUSED/);
    expect(doc.updateSequenceNumber).toBe(2 * EPOCH_STEP + 1);
    expect((await readGraphState(h.kv)).openProjects).toEqual([]);
  });

  it('on a re-check with every project still open, sends nothing', async () => {
    const h = harness();
    await h.store.upsertCause(cause({ id: 'c1' }));
    await h.store.insertRun(run('r1', { workItemKey: 'SHOP-2' }));
    await h.store.insertFailures([failure('f1', 'r1', 'sig-c1')]);
    await syncGraph(h.deps);
    expect((await syncGraph(h.deps, { recheckOpen: true })).sent).toBe(0);
  });

  it('deletes the Documents of causes that are gone and forgets them', async () => {
    const h = harness();
    await addCauses(h.store, 1);
    await h.kv.set(GRAPH_STATE_KEY, { ids: ['gone-1', 'gone-2'], errorIds: ['gone-1'] });
    const out = await syncGraph(h.deps);
    expect(out.deleted).toBe(2);
    expect(h.graph.deletes[0]).toEqual({ objectType: 'atlassian:document', externalIds: ['why-red-gone-1', 'why-red-gone-2'], connectionId: 'conn-1' });
    expect(await readGraphState(h.kv)).toMatchObject({ ids: ['c0000'], errorIds: [] });
  });

  it('keeps a gone id when the delete fails, so the next run tries again', async () => {
    const h = harness();
    h.graph.failDeletes();
    await h.kv.set(GRAPH_STATE_KEY, { ids: ['gone-1'], errorIds: [] });
    expect(await syncGraph(h.deps)).toMatchObject({ deleted: 0, failedBatches: 1 });
    expect((await readGraphState(h.kv)).ids).toEqual(['gone-1']);
  });

  it('a merged cause sends no Document, leaves the queue, and its old Document is deleted', async () => {
    const h = harness();
    await h.store.upsertCause(cause({ id: 'm1' }));
    await h.store.markGraphSynced('m1', 1);
    await h.kv.set(GRAPH_STATE_KEY, { ids: ['m1'], errorIds: [] });
    await h.store.upsertCause(cause({ id: 'm1', signatureHashes: [] }));
    await syncGraph(h.deps);
    expect(h.graph.sets).toHaveLength(0);
    expect(h.graph.deletes[0].externalIds).toEqual(['why-red-m1']);
    expect(await h.store.causes({ staleGraph: true })).toHaveLength(0);
  });
});

describe('sc.graphSync job and helpers', () => {
  it('requestGraphSync enqueues nothing when not connected', async () => {
    const fj = useFakeJobs();
    const h = harness({ connected: false });
    registerGraphSync(h.deps);
    await requestGraphSync(h.kv);
    expect(fj.jobs).toHaveLength(0);
  });

  it('requestGraphSync runs one job per key: one sync, one backfill per connection', async () => {
    const fj = useFakeJobs();
    const h = harness();
    registerGraphSync(h.deps);
    await requestGraphSync(h.kv);
    await requestGraphSync(h.kv);
    await requestGraphSync(h.kv, { backfill: true, connectionId: 'conn-1' });
    expect(fj.jobs.map((j) => [j.type, j.idemKey])).toEqual([
      [GRAPH_SYNC_JOB, 'graph:sync'], [GRAPH_SYNC_JOB, 'graph:backfill:conn-1'],
    ]);
    await addCauses(h.store, 2);
    await fj.runAll();
    expect(await h.store.causes({ staleGraph: true })).toHaveLength(0);
  });

  it('the step throws on the first try when a batch failed, and returns on the retry', async () => {
    const fj = useFakeJobs();
    const h = harness({ graph: fakeGraph(() => ({ success: false, error: 'down' })) });
    registerGraphSync(h.deps);
    await addCauses(h.store, 1);
    const step = fj.types.get(GRAPH_SYNC_JOB)![0];
    const ctx = { jobId: 'j', payload: {}, state: undefined, step: 0, progress: async () => undefined };
    await expect(step.run({ ...ctx, attempt: 1 })).rejects.toThrow('1 batches failed');
    await expect(step.run({ ...ctx, attempt: 2 })).resolves.toMatchObject({ failedBatches: 1 });
  });

  it('graphSweep starts a sync for fresh queued causes, and only hourly for failing ones', async () => {
    const fj = useFakeJobs();
    const h = harness();
    registerGraphSync(h.deps);
    const now = Date.parse('2026-03-05T12:00:00.000Z');
    await h.kv.set(GRAPH_STATE_KEY, { ids: [], errorIds: [], format: DOCUMENT_FORMAT });
    expect(await graphSweep(h.store, h.kv, now)).toBe(false);
    await addCauses(h.store, 1);
    await h.kv.set(GRAPH_STATE_KEY, { ids: [], errorIds: ['c0000'], lastErrorAt: '2026-03-05T11:30:00.000Z', format: DOCUMENT_FORMAT });
    expect(await graphSweep(h.store, h.kv, now)).toBe(false);
    expect(await graphSweep(h.store, h.kv, Date.parse('2026-03-05T11:30:00.000Z') + ERROR_RETRY_MS)).toBe(true);
    expect(fj.jobs).toHaveLength(1);
  });

  it('graphSweep starts a sync when a sent cause is gone, and never when not connected', async () => {
    useFakeJobs();
    const h = harness();
    registerGraphSync(h.deps);
    await h.kv.set(GRAPH_STATE_KEY, { ids: ['gone'], errorIds: [], format: DOCUMENT_FORMAT });
    expect(await graphSweep(h.store, h.kv)).toBe(true);
    const off = harness({ connected: false });
    await addCauses(off.store, 1);
    expect(await graphSweep(off.store, off.kv)).toBe(false);
  });

  it('graphSweep starts a sync, with no SQL read, when the Documents predate the current format', async () => {
    const fj = useFakeJobs();
    const h = harness();
    registerGraphSync(h.deps);
    const reads = vi.spyOn(h.store, 'causes');
    await h.kv.set(GRAPH_STATE_KEY, { ids: ['c0000'], errorIds: [] });
    expect(await graphSweep(h.store, h.kv)).toBe(true);
    expect(reads).not.toHaveBeenCalled();
    expect(fj.jobs.map((j) => j.payload)).toEqual([{ backfill: false }]);
  });

  it('graphSweep re-checks the open projects and asks for a re-check sync, with no SQL read, when one closed', async () => {
    const fj = useFakeJobs();
    const h = harness();
    registerGraphSync(h.deps);
    const reads = vi.spyOn(h.store, 'causes');
    await h.kv.set(GRAPH_STATE_KEY, { ids: [], errorIds: [], format: DOCUMENT_FORMAT, openProjects: ['HR', 'SHOP'] });
    const asked: string[][] = [];
    const allOpen = async (keys: string[]): Promise<Set<string>> => { asked.push(keys); return new Set(keys); };
    expect(await graphSweep(h.store, h.kv, Date.now(), allOpen)).toBe(false);
    expect(asked).toEqual([['HR', 'SHOP']]);
    expect(fj.jobs).toHaveLength(0);
    reads.mockClear();
    expect(await graphSweep(h.store, h.kv, Date.now(), async () => new Set(['SHOP']))).toBe(true);
    expect(await graphSweep(h.store, h.kv, Date.now(), async () => { throw new Error('jira down'); })).toBe(true);
    expect(reads).not.toHaveBeenCalled();
    expect(fj.jobs.map((j) => j.payload)).toEqual([{ backfill: false, recheckOpen: true }]);
  });

  it('the sync job passes the re-check on to syncGraph', async () => {
    const fj = useFakeJobs();
    const h = harness();
    registerGraphSync(h.deps);
    await h.store.upsertCause(cause({ id: 'c1' }));
    await h.store.insertRun(run('r1', { workItemKey: 'HR-2' }));
    await h.store.insertFailures([failure('f1', 'r1', 'sig-c1')]);
    await syncGraph(h.deps);
    h.deps.openProjects = async () => new Set();
    await requestGraphSync(h.kv, { recheckOpen: true });
    await fj.runAll();
    expect(h.graph.sets).toHaveLength(2);
    expect(h.graph.sets[1].objects[0]['atlassian:document'].content.text).not.toContain('HR-2');
  });

  it('graphStatus counts synced live causes and reports failing ones', async () => {
    const h = harness();
    expect((await graphStatus(h.store, harness({ connected: false }).kv)).connection).toEqual({ connected: false, synced: 0, total: 0 });
    await addCauses(h.store, 3);
    await h.store.upsertCause(cause({ id: 'merged', signatureHashes: [] }));
    h.graph.client.setObjects = async () => rejectedFor(['c0002']);
    await syncGraph(h.deps);
    const s = await graphStatus(h.store, h.kv);
    expect(s.connection).toEqual({ connected: true, name: 'Why Red causes', synced: 2, total: 3, lastSyncAt: '2026-03-05T12:00:00.000Z' });
    expect([...s.errorIds]).toEqual(['c0002']);
  });
});
