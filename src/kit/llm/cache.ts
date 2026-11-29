// The answer cache (contract C6). All cache KVS access lives here. The key covers the job, the
// model, the system prompt and the schema, so a change to any of them misses instead of returning
// a stale answer. Only validated answers are stored. The cache is best effort: a KVS failure is a
// miss on read and a skipped write, never an error for the caller.
import { kvs } from '../internal/runtime';
import { CACHE_MAX_BYTES, CACHE_TTL_DAYS } from '../config';
import { canonicalJson, sha256Hex } from '../internal/hash';
import { logWarn } from '../internal/log';
import type { JsonSchema } from '../types';

const CACHE_TTL = { value: CACHE_TTL_DAYS, unit: 'DAYS' } as const;

// Stored wrapped, so a valid answer of null or false still reads back as a hit.
interface CacheEntry { data: unknown }

export interface CacheKeyParts {
  job: string;
  model: string;
  system: string;
  schema: JsonSchema;
  cacheKey: string;
}

/** llmcache:{sha256(job + model + sha256(system) + sha256(schema) + cacheKey)} */
export function cacheKvsKey(p: CacheKeyParts): string {
  const inner = p.job + p.model + sha256Hex(p.system) + sha256Hex(canonicalJson(p.schema)) + p.cacheKey;
  return `llmcache:${sha256Hex(inner)}`;
}

function errorName(e: unknown): string {
  const name = (e as { name?: unknown } | null)?.name;
  return typeof name === 'string' ? name : 'Error';
}

/** The stored answer, or a miss (also on a KVS failure). */
export async function readCache(key: string): Promise<{ hit: true; data: unknown } | { hit: false }> {
  try {
    const entry = await kvs.get<CacheEntry>(key);
    if (entry && typeof entry === 'object' && 'data' in entry) return { hit: true, data: entry.data };
  } catch (e) {
    logWarn('llm', 'cache read failed', { error: errorName(e) });
  }
  return { hit: false };
}

/** Store a validated answer for 30 days. Returns false when it was too big or the write failed. */
export async function writeCache(key: string, data: unknown): Promise<boolean> {
  const entry: CacheEntry = { data };
  const bytes = Buffer.byteLength(JSON.stringify(entry), 'utf8');
  if (bytes > CACHE_MAX_BYTES) {
    logWarn('llm', 'answer too big to cache', { bytes });
    return false;
  }
  try {
    await kvs.set(key, entry, { ttl: CACHE_TTL });
    return true;
  } catch (e) {
    logWarn('llm', 'cache write failed', { error: errorName(e) });
    return false;
  }
}
