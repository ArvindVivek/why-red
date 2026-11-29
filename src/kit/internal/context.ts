// Per-invocation context for the kit, carried with AsyncLocalStorage so no frozen signature has
// to change (contract C7, C12, C13). Nothing here is module-level tenant data: each value lives
// only for the async call tree that set it.
import { AsyncLocalStorage } from 'node:async_hooks';
import { ROVO_CALL_BUDGET_MS } from '../config';
import type { LlmUsage } from '../types';
import { now } from './clock';

// ---- Job context (set by the job runner around each step) ----

export interface JobContextInfo {
  jobId: string;
  type: string;
  step: number;      // 0-based
  attempt: number;   // 1 on the first try
}

const jobStore = new AsyncLocalStorage<JobContextInfo>();

export function runInJob<T>(ctx: JobContextInfo, fn: () => Promise<T>): Promise<T> {
  return jobStore.run(ctx, fn);
}

export function currentJob(): JobContextInfo | undefined {
  return jobStore.getStore();
}

// ---- Rovo action context (contract C7) ----

interface RovoContext { deadline: number }

const rovoStore = new AsyncLocalStorage<RovoContext>();

/**
 * Wrap a Rovo action handler. Inside it, generateJSON gives each fast-tier attempt the time left
 * before a deadline 45 s from now (capped at 40 s), so the whole call fits the 55 s Rovo limit.
 */
export function runInRovoAction<T>(fn: () => Promise<T>): Promise<T> {
  return rovoStore.run({ deadline: now() + ROVO_CALL_BUDGET_MS }, fn);
}

/** Epoch ms when the current Rovo action's model budget ends, or undefined outside one. */
export function currentRovoDeadline(): number | undefined {
  return rovoStore.getStore()?.deadline;
}

// ---- Eval collector (contract C12) ----

export interface EvalCollector {
  promptHashes: Set<string>;   // sha256(model + system + schema) per generateJSON call
  aiCalls: number;             // generateJSON calls that reached the cache or a model
  cachedCalls: number;         // of those, cache hits
  costUsd: number;             // summed cost, retries included
}

const evalStore = new AsyncLocalStorage<EvalCollector>();

/** Run fn with a fresh collector; every generateJSON call inside reports to it. */
export async function withEvalCollector<T>(fn: () => Promise<T>): Promise<{ value: T; collector: EvalCollector }> {
  const collector: EvalCollector = { promptHashes: new Set(), aiCalls: 0, cachedCalls: 0, costUsd: 0 };
  const value = await evalStore.run(collector, fn);
  return { value, collector };
}

/**
 * Called by the generateJSON pipeline once per call that got past the pre-call gates (a cache hit
 * or at least one attempt), with the usage summed over its attempts. A no-op outside an eval.
 */
export function reportPrompt(promptHash: string, usage: LlmUsage): void {
  const c = evalStore.getStore();
  if (!c) return;
  c.promptHashes.add(promptHash);
  c.aiCalls += 1;
  if (usage.cached) c.cachedCalls += 1;
  c.costUsd += usage.costUsd;
}

// ---- Seed tag (contract C13) ----

export const DEFAULT_SEED_TAG = 'sample';

const seedStore = new AsyncLocalStorage<string>();

/** Every ensure* call inside fn records its objects under `tag`. */
export function withSeedTag<T>(tag: string, fn: () => Promise<T>): Promise<T> {
  return seedStore.run(tag, fn);
}

export function currentSeedTag(): string {
  return seedStore.getStore() ?? DEFAULT_SEED_TAG;
}
