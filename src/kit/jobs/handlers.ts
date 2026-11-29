// The three Forge entry points every app wires into its manifest (design section 10, contract C10).
// None of them reaches a model (CLAUDE.md rule 3): this folder never imports src/llm.
import { MIGRATE_JOB_TYPE } from '../config';
import { newId } from '../internal/hash';
import { logSafe, logWarn } from '../internal/log';
import { ensureJobTable, registeredMigrations, runMigrations } from '../sql/migrations';
import { defineJob, enqueue, reap, runJobEvent } from './index';

// The kit's own job: run the kit DDL and the app's registered migrations inside the consumer,
// where the DDL time limits are easy to meet (design section 5).
defineJob<Record<string, never>, null>(MIGRATE_JOB_TYPE, [
  {
    name: 'Setting up',
    run: async () => {
      await runMigrations(registeredMigrations());
      return null;
    },
  },
]);

function errorName(e: unknown): string {
  return e instanceof Error ? e.name : typeof e;
}

/** Queue consumer for `kit-jobs`. The event body is only { jobId, step }. */
export async function jobConsumer(event: unknown, _context: unknown): Promise<unknown> {
  const body = (event as { body?: { jobId?: unknown; step?: unknown } } | null)?.body;
  const jobId = body?.jobId;
  const step = body?.step;
  if (typeof jobId !== 'string' || !jobId || typeof step !== 'number' || !Number.isInteger(step) || step < 0) {
    logWarn('jobs', 'event dropped: not a kit job event');
    return undefined;
  }
  return runJobEvent(jobId, step);
}

/** Scheduled every five minutes: migrations as a fallback, then the reaper. Never calls a model. */
export async function reaperTrigger(_event: unknown, _context: unknown): Promise<unknown> {
  // Migrations first, so a site whose install trigger failed gets kit_job before reap() reads it.
  try {
    await runMigrations(registeredMigrations());
  } catch (e) {
    logWarn('sql', 'fallback migrations failed', { error: errorName(e) });
  }
  try {
    const requeued = await reap();
    return { requeued };
  } catch (e) {
    logWarn('jobs', 'reaper pass failed', { error: errorName(e) });
    return { requeued: 0 };
  }
}

/** avi:forge:installed:app and avi:forge:upgraded:app: enqueue the kit.migrate job. */
export async function installTrigger(_event: unknown, _context: unknown): Promise<unknown> {
  try {
    // enqueue writes a kit_job row, so that one table must exist first on a fresh install.
    await ensureJobTable();
    // A fresh key per install or upgrade: a fixed key would make every later upgrade a no-op.
    const { jobId } = await enqueue(MIGRATE_JOB_TYPE, {}, `${MIGRATE_JOB_TYPE}:${newId()}`);
    logSafe('sql', 'migration job queued', { jobId });
    return { jobId };
  } catch (e) {
    // The reaper runs the same migrations within five minutes.
    logWarn('sql', 'could not queue the migration job', { error: errorName(e) });
    return undefined;
  }
}
