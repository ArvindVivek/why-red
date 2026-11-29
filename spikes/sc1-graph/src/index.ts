import Resolver from '@forge/resolver';
import type { WebTriggerRequest, WebTriggerResponse } from '@forge/api';
import {
  deleteDocument,
  getStatus,
  getSwitches,
  graphRead,
  indexStatus,
  recordConnectionChange,
  saveSwitches,
  writeDocument,
  type ConnectionChangeRequest,
  type GraphReadInput,
  type WriteInput,
} from './graphOps';
import { clearLog, logShape, readLog } from './log';
import { mergeSwitches, type Switches } from './switches';

// graph:connector datasource.onConnectionChange (design 6.2).
export async function onConnectionChange(req: ConnectionChangeRequest) {
  return recordConnectionChange(req);
}

// The spike page (jira:globalPage). Resolvers run with the clicking user's context, which the graph read needs.
const resolver = new Resolver();
resolver.define('status', async () => ({ ...(await getStatus()), log: await readLog() }));
resolver.define('saveSwitches', async ({ payload }) => saveSwitches(mergeSwitches(await getSwitches(), payload ?? {})));
resolver.define('write', async ({ payload }) => writeDocument(payload as WriteInput, await getSwitches()));
resolver.define('indexStatus', async ({ payload }) => indexStatus(String(payload?.docId ?? '')));
resolver.define('delete', async ({ payload }) => deleteDocument(String(payload?.docId ?? ''), await getSwitches()));
resolver.define('graphRead', async ({ payload, context }) =>
  graphRead(payload as GraphReadInput, await getSwitches(), String(context.cloudId ?? '')),
);
resolver.define('clearLog', async () => {
  await clearLog();
  return { ok: true };
});
export const pageResolver = resolver.getDefinitions();

// The web trigger: the same write, status and delete calls from a terminal, so the lead can script retries.
// ?op=write|status|index|delete &issue=KEY &word=… &docId=… plus any switch (principal, associations, …).
function first(q: Record<string, string[]>, name: string): string | undefined {
  return q[name]?.[0];
}

function json(statusCode: number, body: unknown): WebTriggerResponse {
  return { statusCode, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(body, null, 2) };
}

export async function trigger(req: WebTriggerRequest): Promise<WebTriggerResponse> {
  const q = req.queryParameters ?? {};
  const flat: Record<string, string> = {};
  for (const k of Object.keys(q)) flat[k] = first(q, k) ?? '';
  const switches: Switches = mergeSwitches(await getSwitches(), flat);
  await logShape('web trigger call', { method: req.method, query: flat });
  try {
    switch (flat.op) {
      case 'status':
        return json(200, await getStatus());
      case 'write':
        if (!flat.issue) return json(400, { ok: false, reason: 'Add &issue=KEY-1' });
        return json(200, await writeDocument({ issueKey: flat.issue, word: flat.word, docId: flat.docId }, switches));
      case 'index':
        return json(200, await indexStatus(flat.docId ?? ''));
      case 'delete':
        return json(200, await deleteDocument(flat.docId ?? '', switches));
      default:
        return json(400, { ok: false, reason: 'Use ?op=status, write, index or delete' });
    }
  } catch (e) {
    console.error('[sc1] web trigger failed', e);
    return json(500, { ok: false, reason: e instanceof Error ? e.message : String(e) });
  }
}
