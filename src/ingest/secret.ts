// The per-install ingest secret (design 9, "Ingest auth"): 32 random bytes, base64url, stored with kvs.setSecret.
// Each install makes its own, so no two sites share one. The KVS client is injected; the default loads
// @forge/kvs on first use so tests never load Forge.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const SECRET_KEY = 'sc:ingest-secret';
export const SECRET_BYTES = 32;

export interface SecretKvs {
  getSecret(key: string): Promise<unknown>;
  setSecret(key: string, value: unknown): Promise<void>;
}

export function forgeSecretKvs(): SecretKvs {
  return {
    async getSecret(key) {
      return (await import('@forge/kvs')).kvs.getSecret(key);
    },
    async setSecret(key, value) {
      await (await import('@forge/kvs')).kvs.setSecret(key, value);
    },
  };
}

export function generateSecret(): string {
  return randomBytes(SECRET_BYTES).toString('base64url');
}

export async function readSecret(kv: SecretKvs): Promise<string | null> {
  const v = await kv.getSecret(SECRET_KEY);
  return typeof v === 'string' && v !== '' ? v : null;
}

/** Returns the stored secret, making one the first time (first app-page load by an admin). */
export async function ensureSecret(kv: SecretKvs): Promise<string> {
  const existing = await readSecret(kv);
  if (existing) return existing;
  const fresh = generateSecret();
  await kv.setSecret(SECRET_KEY, fresh);
  return fresh;
}

export async function rotateSecret(kv: SecretKvs): Promise<string> {
  const fresh = generateSecret();
  await kv.setSecret(SECRET_KEY, fresh);
  return fresh;
}

const digest = (s: string): Buffer => createHash('sha256').update(s, 'utf8').digest();

/**
 * Constant-time compare. Both sides are hashed first, so the compare always runs over 32 bytes and leaks neither
 * the secret's length nor how many leading characters matched. No stored secret means nothing matches.
 */
export function secretsMatch(given: string | null | undefined, expected: string | null): boolean {
  if (!expected || typeof given !== 'string' || given === '') return false;
  return timingSafeEqual(digest(given), digest(expected));
}
