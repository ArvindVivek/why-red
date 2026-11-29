import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  SECRET_KEY, ensureSecret, generateSecret, readSecret, rotateSecret, secretsMatch, type SecretKvs,
} from '../../src/ingest/secret';

function fakeKvs(): SecretKvs & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return {
    map,
    async getSecret(k) { return map.get(k); },
    async setSecret(k, v) { map.set(k, v); },
  };
}

describe('ingest secret', () => {
  it('is 32 random bytes in base64url', () => {
    const s = generateSecret();
    expect(s).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(s, 'base64url').length).toBe(32);
    expect(generateSecret()).not.toBe(s);
  });

  it('is made once, kept with setSecret, and replaced by rotate', async () => {
    const kv = fakeKvs();
    expect(await readSecret(kv)).toBeNull();
    const first = await ensureSecret(kv);
    expect(kv.map.get(SECRET_KEY)).toBe(first);
    expect(await ensureSecret(kv)).toBe(first);
    const second = await rotateSecret(kv);
    expect(second).not.toBe(first);
    expect(await readSecret(kv)).toBe(second);
  });

  it('matches only the exact secret, and nothing when none is stored', () => {
    const s = generateSecret();
    expect(secretsMatch(s, s)).toBe(true);
    expect(secretsMatch(`${s}x`, s)).toBe(false);
    expect(secretsMatch(s.slice(0, -1), s)).toBe(false);
    expect(secretsMatch('', s)).toBe(false);
    expect(secretsMatch(null, s)).toBe(false);
    expect(secretsMatch(s, null)).toBe(false);
    expect(secretsMatch('', '')).toBe(false);
  });

  it('compares in constant time: timingSafeEqual over equal-length digests, never ===', () => {
    const src = readFileSync(fileURLToPath(new URL('../../src/ingest/secret.ts', import.meta.url)), 'utf8');
    const body = src.slice(src.indexOf('export function secretsMatch'));
    expect(body).toContain('timingSafeEqual(digest(given), digest(expected))');
    expect(body).not.toMatch(/given\s*===\s*expected|expected\s*===\s*given/);
    // Different lengths still compare (a raw timingSafeEqual would throw and leak the length).
    expect(() => secretsMatch('short', generateSecret())).not.toThrow();
  });
});
