// Personal data reporting (contract C20, v0.3.0). Atlassian requires every app that stores account
// ids to report them weekly through the Personal Data Reporting API and to erase the data of each
// account it reports back as closed. The app supplies its own ids and its own erase; the kit adds
// the owners of its kit_job rows and erases those rows itself (v0.3.2: the payload too, because
// apps pass the clicker's account id there for seeding, src/seed/index.ts ensureProject).
//
// Always vendored: sync-kit refuses to leave this module out (scripts/sync-kit.mjs REQUIRED).
// Logs carry counts only, never an account id.
import { privacy } from '@forge/api';
import { now } from '../internal/clock';
import { errorFields, logSafe, logWarn } from '../internal/log';
import { sql } from '../internal/runtime';
import { affectedRows, fromSqlDate } from '../internal/sql';
import type { JobRow } from '../jobs/store';

export interface AccountRef {
  accountId: string;
  /** RFC 3339: the app's last write for that account. */
  updatedAt: string;
}

export interface PrivacyAdapter {
  /** The app's own stored account ids; the kit adds kit_job owners itself. */
  collect(): Promise<AccountRef[]>;
  /** Remove or blank the app's own rows and KVS keys for these accounts. Must be idempotent. */
  erase(accountIds: string[]): Promise<void>;
}

// Why 90: the report endpoint takes at most 90 accounts per request (@forge/api privacy LIMIT).
// The kit sends one batch at a time, so the closed accounts of every batch that succeeded are
// erased even when a later batch fails.
export const PRIVACY_BATCH = 90;

/**
 * The weekly scheduledTrigger handler (manifest: scope report:personal-data and a
 * scheduledTrigger with interval: week). Never throws: on any error it logs counts and returns,
 * and next week's run reports again. A rerun is safe because erase and the kit blank are idempotent.
 */
export function makePersonalDataHandler(adapter: PrivacyAdapter): () => Promise<void> {
  return async () => {
    const progress = { reported: 0, closed: 0, erased: 0, jobsDeleted: 0, jobsBlanked: 0 };
    let stage = 'collect';
    try {
      const fromApp = await adapter.collect();
      stage = 'read kit_job owners';
      const fromKit = await kitJobOwners();
      const { accounts, badTimes } = mergeAccounts(fromApp, fromKit);
      if (badTimes > 0) logWarn('privacy', 'some updatedAt values did not parse; reported with the latest readable time or now', { count: badTimes });
      if (accounts.length === 0) {
        logSafe('privacy', 'no stored accounts to report');
        return;
      }
      for (let i = 0; i < accounts.length; i += PRIVACY_BATCH) {
        const batch = accounts.slice(i, i + PRIVACY_BATCH);
        stage = 'report';
        const updates = await privacy.reportPersonalData(batch);
        progress.reported += batch.length;
        const closed = [...new Set(updates.filter((u) => u.status === 'closed').map((u) => u.accountId))].filter(isAccountId);
        if (closed.length === 0) continue;
        progress.closed += closed.length;
        stage = 'app erase';
        await adapter.erase(closed);
        stage = 'delete finished kit_job rows';
        progress.jobsDeleted += await deleteFinishedKitJobs(closed);
        stage = 'blank live kit_job rows';
        progress.jobsBlanked += await blankLiveKitJobs(closed);
        progress.erased += closed.length;
      }
      logSafe('privacy', 'personal data report done', { accounts: accounts.length, ...progress });
    } catch (e) {
      logWarn('privacy', 'personal data report stopped; next week retries', { stage, ...progress, ...errorFields(e) });
    }
  };
}

function isAccountId(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Every distinct, non-blank account id with its latest write time, as RFC 3339. An app value whose
 * updatedAt does not parse falls back to the kit's time for the id, else to now (we hold the id
 * now), and is counted so the run can warn.
 */
export function mergeAccounts(fromApp: AccountRef[], fromKit: AccountRef[]): { accounts: AccountRef[]; badTimes: number } {
  const latest = new Map<string, number>();
  let badTimes = 0;
  const unparsed = new Set<string>();
  for (const ref of [...fromKit, ...fromApp]) {
    if (!ref || !isAccountId(ref.accountId)) continue;
    const id = ref.accountId.trim();
    const ms = Date.parse(ref.updatedAt);
    if (Number.isNaN(ms)) {
      if (!latest.has(id)) unparsed.add(id);
      badTimes += 1;
      continue;
    }
    unparsed.delete(id);
    const prev = latest.get(id);
    if (prev === undefined || ms > prev) latest.set(id, ms);
  }
  const at = now();
  for (const id of unparsed) latest.set(id, at);
  const accounts = [...latest].map(([accountId, ms]) => ({ accountId, updatedAt: new Date(ms).toISOString() }));
  return { accounts, badTimes };
}

async function kitJobOwners(): Promise<AccountRef[]> {
  const result = (await sql
    .prepare(
      'SELECT owner_account_id, MAX(updated_at) AS updated_at FROM kit_job ' +
        "WHERE owner_account_id IS NOT NULL AND owner_account_id <> '' GROUP BY owner_account_id",
    )
    .execute()) as { rows?: unknown };
  const rows = Array.isArray(result.rows) ? (result.rows as { owner_account_id?: unknown; updated_at?: unknown }[]) : [];
  const out: AccountRef[] = [];
  for (const r of rows) {
    if (!isAccountId(r.owner_account_id)) continue;
    const ms = fromSqlDate(r.updated_at);
    out.push({ accountId: r.owner_account_id, updatedAt: Number.isNaN(ms) ? '' : new Date(ms).toISOString() });
  }
  return out;
}

// The statuses a job never leaves (typed against the store, so a renamed status fails typecheck).
// Nothing reads a finished job again except a poll by its id, which then gets the not-found answer
// (JOB_NOT_FOUND_MESSAGE); its idem key was already retired, and findActiveJob and the reaper look
// at queued and running rows only.
const FINISHED_JOB_STATUSES: readonly JobRow['status'][] = ['done', 'failed'];

/**
 * Delete the finished kit_job rows these accounts started: the payload, state and messages go
 * with the row. Returns the rows deleted.
 */
async function deleteFinishedKitJobs(accountIds: string[]): Promise<number> {
  const marks = accountIds.map(() => '?').join(', ');
  const statuses = FINISHED_JOB_STATUSES.map((s) => `'${s}'`).join(', ');
  const result = await sql
    .prepare(`DELETE FROM kit_job WHERE owner_account_id IN (${marks}) AND status IN (${statuses})`)
    .bindParams(...accountIds)
    .execute();
  return affectedRows(result);
}

/**
 * Every row these accounts still own after the delete (queued or running, or one that finished in
 * between): NULL the owner and empty the payload ('{}': payload_json is NOT NULL). A step that runs
 * later sees an empty payload; the job's own state stays so it can finish or fail as usual.
 * Returns the rows changed.
 */
async function blankLiveKitJobs(accountIds: string[]): Promise<number> {
  const marks = accountIds.map(() => '?').join(', ');
  const result = await sql
    .prepare(`UPDATE kit_job SET owner_account_id = NULL, payload_json = '{}' WHERE owner_account_id IN (${marks})`)
    .bindParams(...accountIds)
    .execute();
  return affectedRows(result);
}
