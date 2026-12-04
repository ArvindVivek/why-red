// graph:connector datasource.onConnectionChange (design 6.2). An org admin's Connect calls it with CREATED (and
// UPDATED on a rename); Disconnect calls it with DELETED, and Atlassian then deletes that connection's graph data.
// KVS goes through SettingsKvs, so tests run it on a map.
import type { Store } from '../contracts';
import type { SettingsKvs } from '../settings';

/** The live connection; absent means "not connected", and every cause waits in the queue (design 6.4). */
export const CONNECTION_KEY = 'sc:graph:connection';
/** Sync bookkeeping (src/graph/sync.ts): Document ids in the graph, ids that failed, and the last sync time. */
export const GRAPH_STATE_KEY = 'sc:graph:state';

export interface GraphConnection { connectionId: string; name: string; connectedAt: string }

export interface ConnectionChange {
  action: 'CREATED' | 'UPDATED' | 'DELETED';
  name?: string;
  connectionId: string;
  configProperties?: unknown;
}

export interface ConnectorDeps {
  kv: SettingsKvs;
  getStore(): Promise<Store>;
  /** Enqueues the backfill sync (sc.graphSync with backfill: true) for this connection. */
  startBackfill(connectionId: string): Promise<void>;
  now?: () => string;
}

export async function readConnection(kv: SettingsKvs): Promise<GraphConnection | null> {
  const v = (await kv.get(CONNECTION_KEY)) as Partial<GraphConnection> | undefined | null;
  if (!v || typeof v.connectionId !== 'string' || v.connectionId === '') return null;
  return { connectionId: v.connectionId, name: typeof v.name === 'string' ? v.name : '', connectedAt: String(v.connectedAt ?? '') };
}

function isChange(req: unknown): req is ConnectionChange {
  const r = req as Partial<ConnectionChange> | null;
  return !!r && (r.action === 'CREATED' || r.action === 'UPDATED' || r.action === 'DELETED')
    && typeof r.connectionId === 'string' && r.connectionId !== '';
}

export async function handleConnectionChange(req: unknown, deps: ConnectorDeps): Promise<{ success: boolean }> {
  if (!isChange(req)) {
    console.error('onConnectionChange: unexpected request shape', JSON.stringify(req)?.slice(0, 300));
    return { success: false };
  }
  try {
    if (req.action === 'DELETED') {
      const current = await readConnection(deps.kv);
      // A late DELETED for an older connection must not drop the one that replaced it.
      if (current && current.connectionId !== req.connectionId) return { success: true };
      await deps.kv.delete(CONNECTION_KEY);
      await deps.kv.delete(GRAPH_STATE_KEY);
      // Atlassian deletes the graph data itself, so every cause goes back to "waiting" for the next Connect.
      await (await deps.getStore()).resetGraphSync();
      return { success: true };
    }
    const current = await readConnection(deps.kv);
    const connectedAt = current?.connectionId === req.connectionId && current.connectedAt
      ? current.connectedAt
      : (deps.now ?? (() => new Date().toISOString()))();
    if (current && current.connectionId !== req.connectionId) {
      // A new connection holds none of the old one's Documents: forget them and send everything again.
      await deps.kv.delete(GRAPH_STATE_KEY);
      await (await deps.getStore()).resetGraphSync();
    }
    await deps.kv.set(CONNECTION_KEY, { connectionId: req.connectionId, name: req.name ?? '', connectedAt });
    await deps.startBackfill(req.connectionId);
    return { success: true };
  } catch (e) {
    console.error('onConnectionChange failed', e);
    return { success: false };
  }
}

export function makeOnConnectionChange(deps: () => ConnectorDeps): (req: unknown) => Promise<{ success: boolean }> {
  return (req) => handleConnectionChange(req, deps());
}
