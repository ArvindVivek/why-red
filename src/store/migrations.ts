// The app's Forge SQL schema (design 3.2), as kit migrations (contract C11: one statement per migration, and a
// name is stable forever, so a schema change is a new name at the end of the list). The kit runs them from its
// install trigger and its reaper (`registerMigrations(APP_MIGRATIONS)` in src/index.ts).
//
// The SQL is kept to the subset Forge SQL (TiDB, MySQL dialect) and SQLite share, so test/store/sqlStore.test.ts
// runs these exact statements and sqlStore's exact queries on node:sqlite:
//   - indexes are separate CREATE INDEX statements, never inline KEY clauses;
//   - times are ISO-8601 UTC strings in VARCHAR(30) (always written through toIso, so string order is time order);
//   - booleans are TINYINT 0/1; arrays are JSON text.
// Differences from the design 3.2 table: run ids are the app's string ids (`{source}:{idemKey}`), not an auto
// BIGINT, because RunRecord.id is a string every other row points at; there is no sc_signature table, since the
// engine derives signature stats from sc_failure and no Store read needs it; sc_cause keeps its signature list as
// JSON (the order the engine wrote) with sc_cause_signature as the lookup index; sc_counter backs the atomic AI cap
// and ingest rate counters (STATUS finding 4).
import type { Migration } from '../kit';

export const APP_MIGRATIONS: Migration[] = [
  {
    name: 'sc_001_run',
    ddl: `CREATE TABLE IF NOT EXISTS sc_run (
  id VARCHAR(420) NOT NULL PRIMARY KEY,
  idem_key VARCHAR(400) NOT NULL UNIQUE,
  ci VARCHAR(16) NOT NULL,
  repo VARCHAR(200) NOT NULL,
  branch VARCHAR(200) NOT NULL,
  default_branch VARCHAR(200) NOT NULL,
  sha VARCHAR(40) NOT NULL,
  branch_shas_json TEXT NULL,
  pr_number INT NULL,
  pr_target VARCHAR(200) NULL,
  pr_state VARCHAR(16) NULL,
  pr_opened_at VARCHAR(30) NULL,
  job VARCHAR(200) NOT NULL,
  attempt INT NOT NULL,
  run_id VARCHAR(200) NOT NULL,
  run_url VARCHAR(1000) NOT NULL,
  runner_image VARCHAR(200) NULL,
  status VARCHAR(8) NOT NULL,
  started_at VARCHAR(30) NOT NULL,
  received_at VARCHAR(30) NOT NULL,
  work_item_key VARCHAR(64) NULL,
  source VARCHAR(8) NOT NULL,
  simulated TINYINT NOT NULL DEFAULT 0
)`,
  },
  { name: 'sc_002_run_work_item', ddl: 'CREATE INDEX sc_run_work_item ON sc_run (work_item_key, started_at)' },
  { name: 'sc_003_run_branch', ddl: 'CREATE INDEX sc_run_branch ON sc_run (repo, branch, started_at)' },
  { name: 'sc_004_run_sha', ddl: 'CREATE INDEX sc_run_sha ON sc_run (repo, sha, job)' },
  { name: 'sc_005_run_source', ddl: 'CREATE INDEX sc_run_source ON sc_run (source, started_at)' },
  {
    name: 'sc_006_failure',
    ddl: `CREATE TABLE IF NOT EXISTS sc_failure (
  id VARCHAR(440) NOT NULL PRIMARY KEY,
  run_id VARCHAR(420) NOT NULL,
  test_name VARCHAR(500) NULL,
  signature_hash VARCHAR(16) NOT NULL,
  error_line VARCHAR(500) NOT NULL,
  pattern_class VARCHAR(16) NOT NULL,
  frames_json TEXT NOT NULL,
  excerpt TEXT NOT NULL
)`,
  },
  { name: 'sc_007_failure_signature', ddl: 'CREATE INDEX sc_failure_signature ON sc_failure (signature_hash)' },
  { name: 'sc_008_failure_run', ddl: 'CREATE INDEX sc_failure_run ON sc_failure (run_id)' },
  {
    name: 'sc_009_cause',
    ddl: `CREATE TABLE IF NOT EXISTS sc_cause (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  kind VARCHAR(24) NOT NULL,
  kind_evidence VARCHAR(1000) NOT NULL,
  title VARCHAR(500) NOT NULL,
  title_source VARCHAR(8) NOT NULL,
  state VARCHAR(8) NOT NULL,
  jira_key VARCHAR(64) NULL,
  jira_state VARCHAR(10) NOT NULL DEFAULT 'none',
  jira_claimed_at VARCHAR(30) NULL,
  first_seen_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NOT NULL,
  first_bad_sha VARCHAR(40) NULL,
  fixed_sha VARCHAR(40) NULL,
  signature_hashes_json TEXT NOT NULL,
  joins_json TEXT NOT NULL,
  failure_count INT NOT NULL,
  repo_count INT NOT NULL,
  day_count INT NOT NULL,
  last_comment_event_at VARCHAR(30) NULL,
  version INT NOT NULL,
  graph_synced_version INT NOT NULL DEFAULT 0,
  simulated TINYINT NOT NULL DEFAULT 0
)`,
  },
  { name: 'sc_010_cause_state', ddl: 'CREATE INDEX sc_cause_state ON sc_cause (state)' },
  { name: 'sc_011_cause_graph', ddl: 'CREATE INDEX sc_cause_graph ON sc_cause (graph_synced_version, version)' },
  {
    name: 'sc_012_cause_signature',
    ddl: `CREATE TABLE IF NOT EXISTS sc_cause_signature (
  signature_hash VARCHAR(16) NOT NULL PRIMARY KEY,
  cause_id VARCHAR(64) NOT NULL
)`,
  },
  { name: 'sc_013_cause_signature_cause', ddl: 'CREATE INDEX sc_cause_signature_cause ON sc_cause_signature (cause_id)' },
  {
    name: 'sc_014_verdict',
    ddl: `CREATE TABLE IF NOT EXISTS sc_verdict (
  run_id VARCHAR(420) NOT NULL PRIMARY KEY,
  work_item_key VARCHAR(64) NOT NULL,
  verdict VARCHAR(16) NOT NULL,
  evidence_type VARCHAR(20) NULL,
  evidence_run_id VARCHAR(420) NULL,
  evidence_text VARCHAR(1000) NOT NULL,
  next_step VARCHAR(1000) NOT NULL,
  cause_ids_json TEXT NOT NULL,
  computed_at VARCHAR(30) NOT NULL
)`,
  },
  { name: 'sc_015_verdict_work_item', ddl: 'CREATE INDEX sc_verdict_work_item ON sc_verdict (work_item_key, computed_at)' },
  {
    name: 'sc_016_comment_log',
    ddl: `CREATE TABLE IF NOT EXISTS sc_comment_log (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  cause_id VARCHAR(64) NOT NULL,
  posted_at VARCHAR(30) NOT NULL,
  through_event_at VARCHAR(30) NOT NULL,
  run_count INT NOT NULL
)`,
  },
  { name: 'sc_017_comment_log_cause', ddl: 'CREATE INDEX sc_comment_log_cause ON sc_comment_log (cause_id)' },
  {
    name: 'sc_018_counter',
    ddl: `CREATE TABLE IF NOT EXISTS sc_counter (
  k VARCHAR(200) NOT NULL PRIMARY KEY,
  n INT NOT NULL,
  expires_at VARCHAR(30) NOT NULL
)`,
  },
];
