// "Send one more failure" (design 7, acceptance check 6): posts the next scheduled tsc failure through the same
// ingest path as the web trigger (CLAUDE.md rule 6). Its cause already has an issue, so the rules add a comment to
// it and file nothing new. The build is stored as Week A sample data, not live, so "Remove sample data" removes
// it with the rest and the button works again after a reload (a live row survived the removal and kept its cause).
import type { IngestPayload, Store } from '../contracts';
import { ingestPayload } from '../ingest/ingestPayload';
import type { SettingsKvs } from '../settings';
import { rewriteKeys } from './rewriteKeys';
import { SEED_KEYS_KV } from './unseed';
import { oneMorePayload } from './weeks';

export const ONE_MORE_MESSAGES = {
  sent: 'Sent. The comment shows on the sample issue within a few minutes.',
  again: 'That failure was already sent. Remove the sample data and load it again to repeat.',
  noSample: 'Load the sample week first.',
} as const;

export interface OneMoreDeps {
  getStore(): Promise<Store>;
  kv: SettingsKvs;
  now?: () => number;
  payload?: IngestPayload;
}

export async function sendOneMore(deps: OneMoreDeps): Promise<{ ok: boolean; message: string }> {
  const seeded = (await deps.kv.get(SEED_KEYS_KV)) as { keys?: Record<string, string> } | null | undefined;
  if (!seeded?.keys) return { ok: false, message: ONE_MORE_MESSAGES.noSample };
  const p = rewriteKeys(deps.payload ?? oneMorePayload(), seeded.keys);
  const out = await ingestPayload(p, 'weekA', { store: await deps.getStore(), now: deps.now });
  return out.status === 'duplicate'
    ? { ok: false, message: ONE_MORE_MESSAGES.again }
    : { ok: true, message: ONE_MORE_MESSAGES.sent };
}
