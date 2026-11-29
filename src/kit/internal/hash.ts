import { createHash, randomUUID } from 'node:crypto';

/** sha256 of a UTF-8 string, as lowercase hex. */
export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/** JSON with object keys sorted at every level, so equal values always hash the same. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = sortKeys(v);
    }
    return out;
  }
  return value;
}

// ---- The eval hashes (contract C12). Apps import these so their reference files match. ----

/** One model call's prompt fingerprint: sha256(model + system + canonical JSON of the schema). */
export function callPromptHash(model: string, system: string, schema: unknown): string {
  return sha256Hex(model + system + canonicalJson(schema));
}

/** An eval run's promptHash: sha256 of the canonical JSON of the sorted, de-duplicated call hashes. */
export function promptHash(callHashes: Iterable<string>): string {
  return sha256Hex(canonicalJson([...new Set(callHashes)].sort()));
}

/** An eval set's labelsHash: sha256 of the canonical JSON of the labels, in item order. */
export function labelsHash(labels: readonly unknown[]): string {
  return sha256Hex(canonicalJson(labels));
}

/** A new random UUID (v4). */
export function newId(): string {
  return randomUUID();
}
