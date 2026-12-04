// forge-agent-kit backend barrel (contract Part 3). Apps import only from here, src/kit/ui for
// the Custom UI bundle, and src/kit/testing for tests and local eval scripts (never bundled).
// v0.1.0 adds exports to the rc1 set; the breaking changes are listed in CHANGELOG.md.
export type {
  CommentOptions,
  EvalResult,
  IssueFields,
  JobProgressCounts,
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
export { KitHttpError, KitUserError } from './internal/errors';
export { runInRovoAction, withSeedTag } from './internal/context';

// ---- app config (C17) and the site AI switch (C18) ----
export { init, appConfig } from './app-config';
export type { KitConfig, ResolvedKitConfig } from './app-config';
export { getAiEnabled, setAiEnabled } from './ai-switch';

// ---- helpers (C19) ----
export { toSqlDate, fromSqlDate } from './internal/sql';
export { callPromptHash, promptHash, labelsHash } from './internal/hash';

// ---- llm ----
export { getLlm } from './llm';

// ---- caps (C5) ----
export { readLimits, limits, checkAndReserve, record, KitCapError } from './caps';

// ---- jobs ----
export { defineJob, enqueue, findActiveJob, getJob, reap } from './jobs';
export type { EnqueueOptions, JobInfo } from './jobs';

// ---- sql ----
export { registerMigrations, runMigrations } from './sql/migrations';

// ---- evals ----
export { runEval, lastEval, canRerun } from './evals';
export type { EvalOptions, EvalRun } from './evals';

// ---- seed ----
export {
  ensureProject,
  ensureIssue,
  ensurePage,
  ensureRequest,
  removeAll,
  ensureSpace,
  getServiceDeskId,
  ensureServiceDesk,
  ensureComment,
} from './seed';

// ---- resolvers (C14) ----
export { registerKitResolvers, defineResolver, isSiteAdmin, KIT_GET_JOB, KIT_LIMITS, KIT_SET_AI_ENABLED } from './resolvers';
export type { JobStateFilter, KitResolverOptions, KitResolverRequest } from './resolvers';

// ---- the site (v0.1.1) ----
// This site's installation id, read per call from the Forge context; it throws outside Forge
// rather than fall back to an id that other sites would share.
export { getInstallId } from './internal/install';

// ---- personal data reporting (C20, v0.3.0) ----
export { makePersonalDataHandler } from './privacy';
export type { AccountRef, PrivacyAdapter } from './privacy';

// ---- handlers for the manifest (C10) ----
export { jobConsumer, reaperTrigger, installTrigger } from './jobs/handlers';
