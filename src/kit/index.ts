// forge-agent-kit backend barrel (contract Part 3). Apps import only from here (and src/kit/ui
// for the Custom UI bundle). The export set and every signature match the rc1 stub barrel, so a
// re-sync needs no change to app code (contract C15).
export type {
  CommentOptions,
  EvalResult,
  IssueFields,
  JobStatus,
  JobStep,
  JobStepContext,
  JsonSchema,
  LimitsInfo,
  LlmProvider,
  LlmRequest,
  LlmResult,
  LlmUsage,
  Migration,
  ModelTier,
  RequestFields,
  Scorer,
} from './types';
export { KitUserError } from './internal/errors';
export { runInRovoAction, withSeedTag } from './internal/context';

// ---- llm ----
export { getLlm } from './llm';

// ---- jobs ----
export { defineJob, enqueue, getJob, reap } from './jobs';

// ---- sql ----
export { registerMigrations, runMigrations } from './sql/migrations';

// ---- evals ----
export { runEval, lastEval, canRerun } from './evals';

// ---- seed ----
export {
  ensureProject,
  ensureIssue,
  ensurePage,
  ensureRequest,
  removeAll,
  ensureSpace,
  getServiceDeskId,
  ensureComment,
} from './seed';

// ---- resolvers (C14) ----
export { registerKitResolvers } from './resolvers';

// ---- handlers for the manifest (C10) ----
export { jobConsumer, reaperTrigger, installTrigger } from './jobs/handlers';
