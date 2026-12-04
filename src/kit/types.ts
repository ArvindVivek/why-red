// Every frozen type the kit exposes. Part 1 of docs/contract.md is copied exactly; the C1 types
// follow it. Do not change a line in the "Part 1" or "C1" sections without Main's approval and a
// new minor tag. The internal section at the end is the adapter contract between llm/index.ts
// and the two adapters; apps never use it.

// ---- Part 1 (frozen) ----

// kit/llm: the only way any app calls a model
export type ModelTier = 'fast' | 'smart';
export interface LlmUsage {
  provider: 'claude' | 'forge-llm';
  model: string; tokensIn: number; tokensOut: number; costUsd: number; cached: boolean; ms: number;
}
export interface LlmRequest {
  job: string;                 // stable name for the trace table, e.g. 'dz.screen'
  tier: ModelTier;
  system: string;
  user: string;
  schema: JsonSchema;          // strict: additionalProperties false, every field required
  maxOutputTokens: number;
  cacheKey?: string;           // same key returns the stored answer and makes no call
}
export type LlmResult<T> =
  | { ok: true; data: T; usage: LlmUsage }
  | { ok: false; reason: 'cap_reached' | 'refused' | 'invalid_output' | 'timeout' | 'provider_error' | 'ai_off' };
export interface LlmProvider { generateJSON<T>(req: LlmRequest): Promise<LlmResult<T>>; }

// kit/evals
export interface EvalResult { setId: string; n: number; metrics: Record<string, number>; labelsHash: string; promptHash: string; ranAt: string; }

// ---- Part 2, C1: the types Part 1 names ----

// A JSON Schema object. The kit accepts only the strict subset in contract C4; anything else fails
// before a call is made, and the result reason is 'invalid_output'.
export type JsonSchema = { [keyword: string]: unknown };

// One step of a durable job. The runner calls run() once per step; it may call it again after a crash
// or retry, so run() must be idempotent (look up before you create; use ensure* and upserts).
export interface JobStep<P, S> {
  name: string;                       // shown in JobProgress, e.g. 'Reading pages'
  run(ctx: JobStepContext<P, S>): Promise<S>;   // returns the new state; the runner stores it
}
export interface JobStepContext<P, S> {
  jobId: string;
  payload: P;                         // the value passed to enqueue(), read back from kit_job
  state: S | undefined;               // undefined only before the first step finishes
  step: number;                       // 0-based index of this step
  attempt: number;                    // 1 on the first try of this step
  // Updates the message getJob() returns; plain English. counts (v0.2.5) is the job's own count,
  // e.g. { done: 27, total: 40 }; JobProgress fills its bar from it instead of step/total. Omitted,
  // the last counts stay.
  progress(message: string, counts?: JobProgressCounts): Promise<void>;
}

// Scores a whole eval set at once, so set-level metrics such as precision and recall work.
// predicted is null when run() threw for that item.
export type Scorer<L> = (pairs: { predicted: L | null; label: L }[]) => Record<string, number>;

export interface IssueFields {
  projectKey: string;
  issueType: string;                  // name, e.g. 'Task', 'Bug'
  summary: string;
  description?: string;               // plain text; the kit turns it into Atlassian Document Format
  labels?: string[];
  extra?: Record<string, unknown>;    // raw Jira field values, passed through unchanged
}

export interface RequestFields {
  requestTypeId: string;
  summary: string;
  description?: string;
  raiseOnBehalfOf?: string;           // accountId
  extra?: Record<string, unknown>;    // raw requestFieldValues, passed through unchanged
}

// ---- Part 2: added types used by added exports ----

// The exact return shape of Part 1's getJob(), named so the resolver and UI can share it.
// v0.1.0 adds `state`: the state the last finished step returned (absent before the first step
// finishes). The kit.getJob resolver sends it only once the job is done, to keep polls small.
export interface JobStatus {
  status: 'queued' | 'running' | 'done' | 'failed'; step: number; total: number; message: string; state?: unknown;
  progress?: JobProgressCounts;       // v0.2.5: the last counts a step passed to ctx.progress
}

// v0.2.5: a job's own count of its work, for jobs whose step list does not measure it.
export interface JobProgressCounts { done: number; total: number }

// C11: one migration. `name` is stable forever; a schema change is a new name.
export interface Migration { name: string; ddl: string }

// C13: options for ensureComment.
export interface CommentOptions { visibility?: 'public' | 'internal'; as?: 'app' | 'user' }

// C14 / design section 3: what the kit.limits resolver returns and LimitsLine shows.
export interface LimitsInfo {
  aiOn: boolean;           // false when LLM_PROVIDER=off or claude has no key
  usedTokens: number;      // used plus reserved today, input and output tokens
  dailyLimit: number;      // LLM_DAILY_TOKENS_PER_INSTALL
  resetsAt: string;        // ISO time of the next UTC midnight
}

// ---- Internal: the adapter contract (not part of the app-facing API) ----

// The kit's own failure codes (contract C2). They reach the console log and the kit_ai_call
// model suffix, never an LlmResult.
export type InternalCode =
  | 'not_configured' | 'paused' | 'busy' | 'too_long' | 'unavailable' | 'failed' | 'timeout' | 'cancelled';

export interface AttemptOptions {
  model: string;               // the provider's model id for this tier
  maxOutputTokens: number;     // the answer budget for this attempt (raised 50% on a cut-off retry)
  timeoutMs: number;           // the adapter aborts the HTTP call after this long and returns code 'timeout'
}

// One HTTP call's outcome. `usage` is present whenever the provider reported it.
export type AttemptResult =
  | { kind: 'answer'; value: unknown; usage: LlmUsage }          // parsed JSON, not yet schema-checked
  | { kind: 'unreadable'; usage: LlmUsage }                      // a reply whose text is not JSON
  | { kind: 'refused' | 'cut_off'; usage: LlmUsage }
  | { kind: 'error'; code: InternalCode; usage?: LlmUsage };

export interface LlmAdapter {
  provider: 'claude' | 'forge-llm';
  attempt(req: LlmRequest, opts: AttemptOptions): Promise<AttemptResult>;
}
