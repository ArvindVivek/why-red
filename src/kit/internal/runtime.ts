// The Forge services the kit's backend uses, behind one swappable seam. Kit modules import kvs,
// sql, fetch and getAppContext from here, never from @forge/* directly, so the node runtime in
// src/testing/node.ts can run getLlm() in a local eval CLI with in-memory stores. In Forge the
// seam is the real packages; nothing outside src/testing ever calls setRuntime.
//
// @forge/llm is not here: it cannot load outside Forge, so src/llm/forge-llm.ts imports it lazily.
import { __getRuntime, fetch as forgeFetch, getAppContext as forgeAppContext } from '@forge/api';
import { kvs as forgeKvs } from '@forge/kvs';
import { sql as forgeSql } from '@forge/sql';

type Kvs = typeof forgeKvs;
type Sql = typeof forgeSql;

export interface KitRuntime {
  kvs: Kvs;
  sql: Sql;
  fetch: typeof forgeFetch;
  getAppContext: () => { installationAri: { installationId: string } };
  /** The account id of the person whose action started this invocation, if any. */
  accountId: () => string | undefined;
}

/**
 * The invoking user's account id from the Forge runtime (`aaid`). This is a fallback for
 * enqueue() when the app does not pass the owner; apps should pass `req.context.accountId`.
 * Any error, or no user (a trigger or a consumer), gives undefined.
 *
 * Verified live (harness, 2026-12-03): with a user it is the account id; with none (a web
 * trigger, a consumer) the runtime sets the string "undefined", not a missing value, so the
 * placeholder strings are rejected too. Exported for its unit test only.
 */
export function forgeAccountId(): string | undefined {
  try {
    const aaid = __getRuntime().aaid;
    return typeof aaid === 'string' && aaid !== '' && aaid !== 'undefined' && aaid !== 'null'
      ? aaid
      : undefined;
  } catch {
    return undefined;
  }
}

function forgeRuntime(): KitRuntime {
  return {
    kvs: forgeKvs,
    sql: forgeSql,
    fetch: forgeFetch,
    getAppContext: forgeAppContext as unknown as KitRuntime['getAppContext'],
    accountId: forgeAccountId,
  };
}

let current: KitRuntime | undefined;

function active(): KitRuntime {
  return current ?? forgeRuntime();
}

/** Swap some services (testing only). Returns a function that restores the previous set. */
export function setRuntime(overrides: Partial<KitRuntime>): () => void {
  const previous = current;
  current = { ...active(), ...overrides };
  return () => {
    current = previous;
  };
}

/** A live view of one service: every property read goes to the active runtime at call time. */
function live<T extends object>(pick: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      const target = pick();
      const value = Reflect.get(target, prop, target) as unknown;
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
    has(_target, prop) {
      return prop in pick();
    },
  });
}

export const kvs: Kvs = live(() => active().kvs);
export const sql: Sql = live(() => active().sql);

export const fetch: typeof forgeFetch = ((...args: Parameters<typeof forgeFetch>) =>
  active().fetch(...args)) as typeof forgeFetch;

export function getAppContext(): ReturnType<KitRuntime['getAppContext']> {
  return active().getAppContext();
}

export function currentAccountId(): string | undefined {
  return active().accountId();
}
