import { describe, expect, it, vi } from 'vitest';
import { CONNECTION_KEY, GRAPH_STATE_KEY, handleConnectionChange, readConnection } from '../../src/graph/connector';
import { memoryStore } from '../../src/store/memoryStore';
import { cause, mapKvs } from './graphHarness';

async function setup() {
  const store = memoryStore();
  await store.upsertCause(cause({ id: 'c1' }));
  await store.markGraphSynced('c1', 1);
  const kv = mapKvs();
  const startBackfill = vi.fn(async () => undefined);
  const deps = { kv, getStore: async () => store, startBackfill, now: () => '2026-03-05T00:00:00.000Z' };
  return { store, kv, startBackfill, deps };
}

describe('graph connector onConnectionChange', () => {
  it('CREATED stores the connection and starts the backfill', async () => {
    const s = await setup();
    expect(await handleConnectionChange({ action: 'CREATED', connectionId: 'k1', name: 'Causes' }, s.deps)).toEqual({ success: true });
    expect(await readConnection(s.kv)).toEqual({ connectionId: 'k1', name: 'Causes', connectedAt: '2026-03-05T00:00:00.000Z' });
    expect(s.startBackfill).toHaveBeenCalledWith('k1');
  });

  it('UPDATED on the same connection keeps the first connected time and the sync state', async () => {
    const s = await setup();
    await handleConnectionChange({ action: 'CREATED', connectionId: 'k1', name: 'A' }, s.deps);
    await s.kv.set(GRAPH_STATE_KEY, { ids: ['c1'], errorIds: [] });
    await handleConnectionChange({ action: 'UPDATED', connectionId: 'k1', name: 'B' }, { ...s.deps, now: () => '2026-04-01T00:00:00.000Z' });
    expect(await readConnection(s.kv)).toMatchObject({ name: 'B', connectedAt: '2026-03-05T00:00:00.000Z' });
    expect(s.kv.data.has(GRAPH_STATE_KEY)).toBe(true);
    expect(await s.store.causes({ staleGraph: true })).toHaveLength(0);
  });

  it('DELETED clears the connection and puts every cause back in the queue', async () => {
    const s = await setup();
    await handleConnectionChange({ action: 'CREATED', connectionId: 'k1' }, s.deps);
    await s.kv.set(GRAPH_STATE_KEY, { ids: ['c1'], errorIds: [] });
    expect(await handleConnectionChange({ action: 'DELETED', connectionId: 'k1' }, s.deps)).toEqual({ success: true });
    expect(s.kv.data.has(CONNECTION_KEY)).toBe(false);
    expect(s.kv.data.has(GRAPH_STATE_KEY)).toBe(false);
    expect((await s.store.causes({ staleGraph: true })).map((c) => c.id)).toEqual(['c1']);
  });

  it('a late DELETED for an older connection leaves the current one alone', async () => {
    const s = await setup();
    await handleConnectionChange({ action: 'CREATED', connectionId: 'k2' }, s.deps);
    await handleConnectionChange({ action: 'DELETED', connectionId: 'k1' }, s.deps);
    expect((await readConnection(s.kv))?.connectionId).toBe('k2');
    expect(await s.store.causes({ staleGraph: true })).toHaveLength(0);
  });

  it('a new connection id forgets the old Documents and resends everything', async () => {
    const s = await setup();
    await handleConnectionChange({ action: 'CREATED', connectionId: 'k1' }, s.deps);
    await s.kv.set(GRAPH_STATE_KEY, { ids: ['c1'], errorIds: [] });
    await handleConnectionChange({ action: 'CREATED', connectionId: 'k2' }, s.deps);
    expect(s.kv.data.has(GRAPH_STATE_KEY)).toBe(false);
    expect(await s.store.causes({ staleGraph: true })).toHaveLength(1);
    expect(s.startBackfill).toHaveBeenLastCalledWith('k2');
  });

  it('refuses a malformed request without throwing', async () => {
    const s = await setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await handleConnectionChange({ action: 'NOPE', connectionId: 'k1' }, s.deps)).toEqual({ success: false });
    expect(await handleConnectionChange(null, s.deps)).toEqual({ success: false });
    err.mockRestore();
  });

  it('answers success false when the backfill cannot start', async () => {
    const s = await setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    s.startBackfill.mockRejectedValueOnce(new Error('queue down'));
    expect(await handleConnectionChange({ action: 'CREATED', connectionId: 'k1' }, s.deps)).toEqual({ success: false });
    err.mockRestore();
  });
});
