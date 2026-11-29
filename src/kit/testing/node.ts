// The node runtime adapter (contract C19): run getLlm(), runEval() and the caps in plain Node,
// for example in an app's local eval CLI, with in-memory KVS and SQL in place of Forge.
//
//   import { useNodeRuntime } from '../src/kit/testing/node';
//   import { getLlm } from '../src/kit';
//   const runtime = useNodeRuntime();          // LLM_PROVIDER=claude and ANTHROPIC_API_KEY from the shell
//   const result = await getLlm().generateJSON({ ... });
//   runtime.restore();
//
// Only the claude and off providers work here: @forge/llm needs the Forge runtime. The caps,
// the answer cache and the trace rows all live in memory for the life of the process.
// This file never imports vitest, so a script can load it. App bundles never import it.
import { setRuntime, type KitRuntime } from '../internal/runtime';
import { FakeKvs } from './kvs';
import { FakeSql } from './sql';

export interface NodeRuntimeOptions {
  /** What getAppContext() reports as the installation id. Default 'local-install'. */
  installId?: string;
  /** The fetch the Claude adapter uses. Default globalThis.fetch. */
  fetch?: typeof globalThis.fetch;
  /** The user enqueue() records as a job's owner. Default none, as in a trigger. */
  accountId?: string;
}

export interface NodeRuntime {
  kvs: FakeKvs;
  sql: FakeSql;
  /** Put the previous runtime (normally the real Forge one) back. */
  restore: () => void;
}

/** Point the kit at in-memory KVS and SQL and the given fetch. Call restore() when done. */
export function useNodeRuntime(options: NodeRuntimeOptions = {}): NodeRuntime {
  const kvs = new FakeKvs();
  const sql = new FakeSql();
  const installId = options.installId ?? 'local-install';
  const fetch = options.fetch ?? globalThis.fetch;
  const restore = setRuntime({
    kvs: kvs as unknown as KitRuntime['kvs'],
    sql: sql as unknown as KitRuntime['sql'],
    fetch: ((url: string, init?: RequestInit) => fetch(url, init)) as unknown as KitRuntime['fetch'],
    getAppContext: () => ({ installationAri: { installationId: installId } }),
    accountId: () => options.accountId,
  });
  return { kvs, sql, restore };
}
