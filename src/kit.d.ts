// Kit types, copied verbatim from forge-agent-kit docs/contract.md Part 3 (v0.1.0), until the Dec 1 sync puts
// the real kit in src/kit/. Delete this file on that day: './kit' then resolves to src/kit/index.ts.
// The only line added is the Resolver import, which the contract says is the default export of @forge/resolver.
import type Resolver from '@forge/resolver';

// ---- Part 1 (frozen) ----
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
export function getLlm(): LlmProvider;   // picks the adapter from LLM_PROVIDER

export function defineJob<P, S>(type: string, steps: JobStep<P, S>[]): void;   // each step idempotent
export function enqueue<P>(type: string, payload: P, idemKey: string): Promise<{ jobId: string }>;
export function getJob(jobId: string): Promise<{ status: 'queued' | 'running' | 'done' | 'failed'; step: number; total: number; message: string }>;
export function reap(): Promise<number>;   // scheduled trigger; re-queues stalled jobs

export interface EvalResult { setId: string; n: number; metrics: Record<string, number>; labelsHash: string; promptHash: string; ranAt: string; }
export function runEval<I, L>(setId: string, items: { input: I; label: L }[], run: (i: I) => Promise<L>, score: Scorer<L>): Promise<EvalResult>;
export function lastEval(setId: string): Promise<EvalResult | null>;
export function canRerun(setId: string): Promise<boolean>;   // one re-run per site per day

export function ensureProject(key: string, name: string, type: 'software' | 'service_desk'): Promise<string>;
export function ensureIssue(externalKey: string, fields: IssueFields): Promise<string>;
export function ensurePage(externalKey: string, spaceKey: string, title: string, bodyStorage: string): Promise<string>;
export function ensureRequest(externalKey: string, serviceDeskId: string, fields: RequestFields): Promise<string>;
export function removeAll(seedTag: string): Promise<{ removed: number }>;

// ---- Part 2, C1: the types Part 1 names ----
export type JsonSchema = { [keyword: string]: unknown };
export interface JobStep<P, S> { name: string; run(ctx: JobStepContext<P, S>): Promise<S>; }
export interface JobStepContext<P, S> {
  jobId: string; payload: P; state: S | undefined; step: number; attempt: number;
  progress(message: string): Promise<void>;
}
export type Scorer<L> = (pairs: { predicted: L | null; label: L }[]) => Record<string, number>;
export interface IssueFields { projectKey: string; issueType: string; summary: string; description?: string; labels?: string[]; extra?: Record<string, unknown>; }
export interface RequestFields { requestTypeId: string; summary: string; description?: string; raiseOnBehalfOf?: string; extra?: Record<string, unknown>; }

// ---- Part 2: added exports ----
export function runInRovoAction<T>(fn: () => Promise<T>): Promise<T>;                     // C7
export class KitUserError extends Error {}                                                 // C10: its message is shown when a job fails
export function registerMigrations(appMigrations: { name: string; ddl: string }[]): void;  // C11: call once at module load
export function runMigrations(appMigrations: { name: string; ddl: string }[]): Promise<void>; // C11: run by the kit; apps call it only in tests
export function withSeedTag<T>(tag: string, fn: () => Promise<T>): Promise<T>;            // C13: default tag 'sample'
export function ensureSpace(key: string, name: string): Promise<string>;                  // C13
export function getServiceDeskId(projectKey: string): Promise<string>;                    // C13
export function ensureComment(externalKey: string, parentExternalKey: string, body: string,
  opts?: { visibility?: 'public' | 'internal'; as?: 'app' | 'user' }): Promise<string>;   // C13
export function registerKitResolvers(resolver: Resolver): void;                           // C14: adds kit.getJob and kit.limits
// Handler exports for the manifest (C10)
export function jobConsumer(event: unknown, context: unknown): Promise<unknown>;          // re-export as kitJobConsumer
export function reaperTrigger(event: unknown, context: unknown): Promise<unknown>;        // re-export as kitReaper
export function installTrigger(event: unknown, context: unknown): Promise<unknown>;       // re-export as kitInstall

// ---- UI (import from '@kit/ui' in the Custom UI bundle; props from design section 8) ----
// AppShell({ accent, title, actions?, children }); LoadingState({ layout: 'list' | 'table' | 'cards' | 'detail', rows });
// EmptyState({ title, body, action? }); ErrorState({ title?, onRetry }); SampleLimitReached(); LimitsLine();
// JobProgress({ jobId, onDone }). Each app passes its own accent and builds its own layout.
