// All kit DDL, plus the app's registered migrations, run through Forge SQL's migrationRunner
// (design section 5, contract C11). The install trigger's kit.migrate job and the reaper run them;
// since v0.2.7 so does the first kit job call after a deploy that brought new ones, once per
// migration set (runPendingMigrations). Every CREATE uses IF NOT EXISTS and no foreign keys (Forge
// SQL has none). Kit migration names are stable forever; a schema change is a new name.
import { migrationRunner } from '@forge/sql';
import { now } from '../internal/clock';
import { sha256Hex } from '../internal/hash';
import { getInstallId } from '../internal/install';
import { errorFields, logSafe, logWarn } from '../internal/log';
import { kvs } from '../internal/runtime';
import type { Migration } from '../types';

const KIT_JOB: Migration = {
  name: 'kit_v1_job',
  ddl: `CREATE TABLE IF NOT EXISTS kit_job (
  id VARCHAR(36) PRIMARY KEY, type VARCHAR(64) NOT NULL, idem_key VARCHAR(191) NOT NULL,
  status VARCHAR(16) NOT NULL, step INT NOT NULL DEFAULT 0, total INT NOT NULL,
  attempt INT NOT NULL DEFAULT 0, reaped INT NOT NULL DEFAULT 0, message VARCHAR(500) NOT NULL DEFAULT '',
  payload_json MEDIUMTEXT NOT NULL, state_json MEDIUMTEXT NULL,
  heartbeat_at DATETIME(3) NULL, created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY kit_job_idem (idem_key), KEY kit_job_status_hb (status, heartbeat_at)
)`,
};

// The account that started the job, so kit.getJob shows its saved state only to that person
// (contract C10). VARCHAR(128) holds an Atlassian account id with room to spare.
const KIT_JOB_OWNER: Migration = {
  name: 'kit_v3_job_owner',
  ddl: 'ALTER TABLE kit_job ADD COLUMN owner_account_id VARCHAR(128) NULL',
};

// v0.2.5: the job's own count from ctx.progress(message, { done, total }), so JobProgress can fill
// its bar from it. One column per migration: the runner applies each name once, and one ADD COLUMN
// per statement is the plainest DDL for Forge SQL.
const KIT_JOB_PROGRESS_DONE: Migration = {
  name: 'kit_v4_job_progress_done',
  ddl: 'ALTER TABLE kit_job ADD COLUMN progress_done INT NULL',
};
const KIT_JOB_PROGRESS_TOTAL: Migration = {
  name: 'kit_v4_job_progress_total',
  ddl: 'ALTER TABLE kit_job ADD COLUMN progress_total INT NULL',
};

// Every kit_job column, in order. ensureJobTable applies these before the install trigger's first
// enqueue, and every kit_job SELECT reads all of them.
const KIT_JOB_DDL: Migration[] = [KIT_JOB, KIT_JOB_OWNER, KIT_JOB_PROGRESS_DONE, KIT_JOB_PROGRESS_TOTAL];

export const KIT_MIGRATIONS: Migration[] = [
  KIT_JOB,
  {
    name: 'kit_v1_ai_call',
    ddl: `CREATE TABLE IF NOT EXISTS kit_ai_call (
  id VARCHAR(36) PRIMARY KEY, install_id VARCHAR(64) NOT NULL, job VARCHAR(64) NOT NULL,
  input_hash CHAR(64) NOT NULL, provider VARCHAR(16) NOT NULL, model VARCHAR(96) NOT NULL,
  tokens_in INT NOT NULL, tokens_out INT NOT NULL, cost_usd DECIMAL(12,6) NOT NULL,
  cached TINYINT NOT NULL, ok TINYINT NOT NULL, reason VARCHAR(24) NULL, ms INT NOT NULL,
  created_at DATETIME(3) NOT NULL, KEY kit_ai_call_job_time (job, created_at)
)`,
  },
  {
    name: 'kit_v1_eval_result',
    ddl: `CREATE TABLE IF NOT EXISTS kit_eval_result (
  id VARCHAR(36) PRIMARY KEY, set_id VARCHAR(64) NOT NULL, n INT NOT NULL, metrics_json TEXT NOT NULL,
  labels_hash CHAR(64) NOT NULL, prompt_hash CHAR(64) NOT NULL, ms INT NOT NULL, ran_at DATETIME(3) NOT NULL,
  KEY kit_eval_set_time (set_id, ran_at)
)`,
  },
  {
    name: 'kit_v1_seed_object',
    ddl: `CREATE TABLE IF NOT EXISTS kit_seed_object (
  id VARCHAR(36) PRIMARY KEY, seed_tag VARCHAR(64) NOT NULL, product VARCHAR(16) NOT NULL,
  type VARCHAR(32) NOT NULL, external_key VARCHAR(191) NOT NULL, object_id VARCHAR(64) NOT NULL,
  parent_key VARCHAR(191) NULL, seq INT NULL,
  created_at DATETIME(3) NOT NULL, UNIQUE KEY kit_seed_tag_ext (seed_tag, external_key),
  KEY kit_seed_parent (seed_tag, parent_key, seq)
)`,
  },
  // A new name, never an edit of kit_v1_eval_result: applied names are skipped, so this is the only
  // way an installed site gets the column. No IF NOT EXISTS: the runner applies each name once.
  {
    name: 'kit_v2_eval_meta',
    ddl: 'ALTER TABLE kit_eval_result ADD COLUMN meta_json TEXT NULL',
  },
  KIT_JOB_OWNER,
  KIT_JOB_PROGRESS_DONE,
  KIT_JOB_PROGRESS_TOTAL,
];

// The app's list, set once at module load. It is code, never tenant data, so module memory is safe.
let registered: Migration[] = [];

export function registerMigrations(appMigrations: Migration[]): void {
  registered = [...appMigrations];
}

/** The list the kit.migrate job and the reaper pass to runMigrations. */
export function registeredMigrations(): Migration[] {
  return [...registered];
}

/** Kit DDL first, then the app's, in order. Applied names are skipped, so repeating is safe. */
export async function runMigrations(appMigrations: Migration[]): Promise<void> {
  for (const m of [...KIT_MIGRATIONS, ...appMigrations]) migrationRunner.enqueue(m.name, m.ddl);
  const applied = await migrationRunner.run();
  if (applied.length > 0) logSafe('sql', 'migrations applied', { count: applied.length, names: applied.join(',') });
  try {
    await kvs.set(MIGRATED_KEY, migrationSetKey(appMigrations));
  } catch (e) {
    // Only costs one more check on the next kit call; the DDL itself is done.
    logWarn('sql', 'could not record the applied migrations', errorFields(e, { trusted: true }));
  }
}

// v0.2.7. KVS (per installation) holds the migration set last applied in full, so a kit call can
// tell in one read whether this deploy brought new migrations.
export const MIGRATED_KEY = 'kit:migrated';
// The first caller to write this key for a migration set runs it; everyone else goes on.
const MIGRATE_CLAIM_PREFIX = 'kit:migrate-claim:';
// One hour: far longer than any migration run, so a set is claimed once per deploy. If the
// claimed run fails, the reaper's fallback still applies it within five minutes.
const MIGRATE_CLAIM_TTL = { value: 1, unit: 'HOURS' } as const;

/** A short hash of every migration name, kit's then the app's, in order. */
export function migrationSetKey(appMigrations: Migration[]): string {
  return sha256Hex([...KIT_MIGRATIONS, ...appMigrations].map((m) => m.name).join('\n')).slice(0, 16);
}

// Installations this container has seen fully migrated, keyed by installation id, with the set
// key. Ids and hashes only (no tenant data), so module state shared between tenants is safe; a
// deploy starts new containers, so the cache never outlives the code it describes.
const migratedHere = new Map<string, string>();

function installIdOrNull(): string | null {
  try {
    return getInstallId();
  } catch {
    return null;
  }
}

/**
 * v0.2.7. Forge sends avi:forge:upgraded:app only for a major version, so after a normal deploy
 * the install trigger never runs and new migrations would wait for the reaper (up to five
 * minutes). The kit's job calls (enqueue, getJob, kit.getJob) call this first: when the applied
 * set differs from this code's set, the one caller that claims the set runs the migrations inline
 * and the rest go on at once (the job store reads without columns still missing, v0.2.6). Never
 * throws: on any failure the reaper's fallback still runs. Normal cost: one KVS read per
 * container and installation, then nothing.
 */
export async function runPendingMigrations(): Promise<void> {
  try {
    const want = migrationSetKey(registeredMigrations());
    const installId = installIdOrNull();
    if (installId !== null && migratedHere.get(installId) === want) return;
    if ((await kvs.get<string>(MIGRATED_KEY)) === want) {
      if (installId !== null) migratedHere.set(installId, want);
      return;
    }
    try {
      await kvs.set(`${MIGRATE_CLAIM_PREFIX}${want}`, now(), { keyPolicy: 'FAIL_IF_EXISTS', ttl: MIGRATE_CLAIM_TTL });
    } catch {
      return; // Someone else claimed this set and is running it, or already has.
    }
    logSafe('sql', 'running new migrations on the first call after a deploy', { set: want });
    await runMigrations(registeredMigrations());
    if (installId !== null) migratedHere.set(installId, want);
  } catch (e) {
    logWarn('sql', 'first-call migrations failed; the reaper will retry', errorFields(e, { trusted: true }));
  }
}

/** Tests only: forget which installations this container has seen migrated. */
export function resetMigratedCache(): void {
  migratedHere.clear();
}

/**
 * Create only kit_job and its added columns, so the install trigger can enqueue the kit.migrate job
 * on a fresh install or an upgrade (enqueue writes, and the job runner reads, every kit_job
 * column). The rest of the DDL runs inside that job.
 */
export async function ensureJobTable(): Promise<void> {
  for (const m of KIT_JOB_DDL) migrationRunner.enqueue(m.name, m.ddl);
  await migrationRunner.run();
}
