// All kit DDL, plus the app's registered migrations, run through Forge SQL's migrationRunner
// (design section 5, contract C11). migrationRunner must run from a trigger or a consumer, never
// lazily on first use. Every statement uses IF NOT EXISTS and no foreign keys (Forge SQL has none).
// Kit migration names are stable forever; a schema change is a new name such as kit_v2_job.
import { migrationRunner } from '@forge/sql';
import { logSafe } from '../internal/log';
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
}

/**
 * Create only kit_job and its owner column, so the install trigger can enqueue the kit.migrate
 * job on a fresh install or an upgrade (enqueue writes every kit_job column). The rest of the DDL
 * runs inside that job.
 */
export async function ensureJobTable(): Promise<void> {
  migrationRunner.enqueue(KIT_JOB.name, KIT_JOB.ddl);
  migrationRunner.enqueue(KIT_JOB_OWNER.name, KIT_JOB_OWNER.ddl);
  await migrationRunner.run();
}
