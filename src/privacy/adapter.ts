// Personal data (kit contract C20). Why Red keeps one account id of its own: the `lead` in each
// "Load sample week" job's payload (kit_job.payload_json, type sc.seed), the person who clicked, made
// the sample project's lead. The kit reports and blanks kit_job.owner_account_id but never reads
// payloads, so this adapter reports those leads and blanks them for closed accounts.
// sc_* rows, failure text and KVS hold no account id. The AI paste cap would key sc_counter by
// account (src/ai/caps.ts allowPaste), but nothing calls it yet; the adapter covers those keys anyway
// so turning it on can't leave ids unreported.
// Logs nothing: the kit's handler logs counts, never an id.
import type { PrivacyAdapter } from '../kit';
import type { SqlClient } from '../store/sqlStore';
import { SEED_JOB } from '../seed/seedJob';

type Row = Record<string, unknown>;

/** The sc_counter key prefix of the per-person AI paste cap (src/ai/caps.ts). */
export const PASTE_COUNTER_PREFIX = 'sc:ai:paste:';

export interface PrivacyDeps {
  /** Default: the real @forge/sql client, loaded on first use. */
  sql?: SqlClient;
}

function client(deps: PrivacyDeps): () => Promise<SqlClient> {
  return async () => deps.sql ?? ((await import('@forge/sql')).sql as unknown as SqlClient);
}

/** A kit_job DATETIME(3) or an ISO string as RFC 3339; '' when it doesn't parse (the kit then uses its own time). */
function rfc3339(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  if (typeof value !== 'string' || value === '') return '';
  const iso = value.replace(' ', 'T');
  const ms = Date.parse(/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(ms) ? '' : new Date(ms).toISOString();
}

function leadOf(payloadJson: unknown): string | null {
  if (typeof payloadJson !== 'string') return null;
  try {
    const lead = (JSON.parse(payloadJson) as { lead?: unknown } | null)?.lead;
    return typeof lead === 'string' && lead.trim() !== '' ? lead : null;
  } catch {
    return null;
  }
}

export function privacyAdapter(deps: PrivacyDeps = {}): PrivacyAdapter {
  const getClient = client(deps);
  const select = async (query: string, params: (string | number)[] = []): Promise<Row[]> => {
    const rows = (await (await getClient()).prepare(query).bindParams(...params).execute()).rows;
    return Array.isArray(rows) ? (rows as Row[]) : [];
  };
  const exec = async (query: string, params: (string | number)[]): Promise<void> => {
    await (await getClient()).prepare(query).bindParams(...params).execute();
  };
  const seedRows = () => select('SELECT id, payload_json, updated_at FROM kit_job WHERE type = ?', [SEED_JOB]);
  const pasteRows = () => select('SELECT k, expires_at FROM sc_counter WHERE k LIKE ?', [`${PASTE_COUNTER_PREFIX}%`]);
  /** sc_counter key `sc:ai:paste:<accountId>:<window>`; the window is the part after the last colon. */
  const pasteAccount = (k: unknown): string | null => {
    if (typeof k !== 'string' || !k.startsWith(PASTE_COUNTER_PREFIX)) return null;
    const rest = k.slice(PASTE_COUNTER_PREFIX.length);
    const cut = rest.lastIndexOf(':');
    const id = cut > 0 ? rest.slice(0, cut) : '';
    return id.trim() === '' ? null : id;
  };

  return {
    async collect() {
      const out = [];
      for (const r of await seedRows()) {
        const accountId = leadOf(r.payload_json);
        if (accountId) out.push({ accountId, updatedAt: rfc3339(r.updated_at) });
      }
      for (const r of await pasteRows()) {
        const accountId = pasteAccount(r.k);
        // A counter's last write is at most a day before it expires; its expiry is the nearest time we hold.
        if (accountId) out.push({ accountId, updatedAt: rfc3339(r.expires_at) });
      }
      return out;
    },

    async erase(accountIds) {
      const closed = new Set(accountIds.filter((id) => typeof id === 'string' && id !== ''));
      if (closed.size === 0) return;
      for (const r of await seedRows()) {
        const lead = leadOf(r.payload_json);
        if (!lead || !closed.has(lead) || typeof r.id !== 'string') continue;
        const payload = { ...(JSON.parse(r.payload_json as string) as object), lead: '' };
        await exec('UPDATE kit_job SET payload_json = ? WHERE id = ?', [JSON.stringify(payload), r.id]);
      }
      for (const r of await pasteRows()) {
        const id = pasteAccount(r.k);
        if (id && closed.has(id)) await exec('DELETE FROM sc_counter WHERE k = ?', [r.k as string]);
      }
    },
  };
}
