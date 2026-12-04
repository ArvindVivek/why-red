// Environment reading, prices and every tuning constant in the kit. Each constant carries a
// one-line reason (CLAUDE.md rule 7). This file must stay free of side effects at import time.
import { appConfig } from './app-config';
import { logWarn } from './internal/log';

// ---- Environment (contract Part 1; read on every call, never cached) ----

export type ProviderName = 'claude' | 'forge-llm' | 'off';

export interface KitEnv {
  provider: ProviderName;
  apiKey: string | undefined;
  modelFast: string;
  modelSmart: string;
  dailyTokensPerInstall: number;
  monthlyUsdGlobal: number;
}

export const ENV_DEFAULTS = {
  provider: 'claude' as ProviderName,
  modelFast: 'claude-haiku-5-5',
  modelSmart: 'claude-sonnet-5-5',
  // The daily token default is init({ dailyTokens }) in app-config.ts (default 150,000 there).
  // Per site, because KVS is per installation; the Console workspace limit is the real ceiling.
  monthlyUsdGlobal: 40,
};

function positiveNumber(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Read the kit's environment variables with the contract defaults. Call it per request. */
export function readEnv(env: Record<string, string | undefined> = process.env): KitEnv {
  const rawProvider = (env.LLM_PROVIDER ?? '').trim().toLowerCase();
  const provider: ProviderName =
    rawProvider === 'off' || rawProvider === 'forge-llm' || rawProvider === 'claude' ? rawProvider : ENV_DEFAULTS.provider;
  const apiKey = env.ANTHROPIC_API_KEY?.trim() || undefined;
  return {
    provider,
    apiKey,
    modelFast: env.LLM_MODEL_FAST?.trim() || ENV_DEFAULTS.modelFast,
    modelSmart: env.LLM_MODEL_SMART?.trim() || ENV_DEFAULTS.modelSmart,
    // The variable wins over init({ dailyTokens }), so an owner can change it without a build.
    dailyTokensPerInstall: positiveNumber(env.LLM_DAILY_TOKENS_PER_INSTALL, appConfig().dailyTokens),
    monthlyUsdGlobal: positiveNumber(env.LLM_MONTHLY_USD_GLOBAL, ENV_DEFAULTS.monthlyUsdGlobal),
  };
}

/** True when the configured provider can make calls (contract C2, the ai_off row). */
export function aiIsOn(env: KitEnv): boolean {
  if (env.provider === 'off') return false;
  if (env.provider === 'claude' && !env.apiKey) return false;
  return true;
}

// ---- Prices (contract C8), USD per million tokens ----

export interface PriceRow {
  inPerM: number;
  outPerM: number;
  cacheReadPerM?: number;
  longAboveTokensIn?: number;   // prompts above this many input tokens use the long prices
  longInPerM?: number;
  longOutPerM?: number;
}

// From the claude-api skill, cached 2026-11-03.
export const PRICES: Record<string, PriceRow> = {
  'claude-haiku-5-5': { inPerM: 0.1, outPerM: 0.5, longAboveTokensIn: 100_000, longInPerM: 0.5, longOutPerM: 2.5 },
  'claude-sonnet-5-5': { inPerM: 2, outPerM: 10, cacheReadPerM: 0.1 },
};

// Unknown models are priced as Sonnet, so the cost errs high (contract C8).
export const FALLBACK_PRICE_MODEL = 'claude-sonnet-5-5';

// Forge LLM credits to USD. Null until spike Q4 sets it; until then Forge LLM calls are priced at
// the Claude list price (contract C8).
export const FORGE_CREDIT_USD: number | null = null;

/** costUsd = tokensIn * in + tokensOut * out (thinking bills as output). */
export function costUsd(model: string, tokensIn: number, tokensOut: number): number {
  let row = PRICES[model];
  if (!row) {
    logWarn('llm', `no price for ${model}`);
    row = PRICES[FALLBACK_PRICE_MODEL] as PriceRow;
  }
  const long = row.longAboveTokensIn !== undefined && tokensIn > row.longAboveTokensIn;
  const inPerM = long ? (row.longInPerM ?? row.inPerM) : row.inPerM;
  const outPerM = long ? (row.longOutPerM ?? row.outPerM) : row.outPerM;
  return (tokensIn * inPerM + tokensOut * outPerM) / 1_000_000;
}

// ---- Claude request (contract C3) ----

export const ANTHROPIC_ENDPOINT = 'https://api.anthropic.com/v1/messages';
export const ANTHROPIC_VERSION = '2023-06-01';
// Sonnet 5.5 thinks adaptively and cannot turn it off; this headroom keeps thinking from
// crowding out the answer budget the app asked for.
export const THINKING_HEADROOM = 4096;
// Closeout's quality and medical-device text is the most likely to be declined, so smart-tier
// calls let Anthropic re-run a policy decline on a fallback model inside the same call.
export const SMART_SERVER_FALLBACK = true;
export const SERVER_FALLBACK_BETA = 'server-side-fallback-2026-07-01';
// Haiku's default effort is medium; the fast tier is for short screening calls.
export const FAST_EFFORT = 'low';
export const SMART_EFFORT = 'medium';

// ---- Timeouts (contract C7) ----

// Queue consumers get up to 900 s; 120 s fits two attempts plus the step's own work in a
// 300 s consumer timeout.
export const JOB_ATTEMPT_TIMEOUT_MS = 120_000;
// Leaves 7 s of the 25 s resolver limit for the cap check, the trace row and the reply.
export const RESOLVER_ATTEMPT_TIMEOUT_MS = 18_000;
// A single fast-tier attempt inside a Rovo action never runs longer than this.
export const ROVO_ATTEMPT_MAX_MS = 40_000;
// Leaves 10 s of the 55 s Rovo action limit for the permission check, the trace row and the reply.
export const ROVO_CALL_BUDGET_MS = 45_000;
// A retry with less time than this left cannot finish a Haiku answer, so it is skipped.
export const ROVO_MIN_RETRY_MS = 8_000;
// A cut-off answer is retried once with this much more room (contract C2).
export const CUT_OFF_RETRY_FACTOR = 1.5;
// Deliberately low characters-per-token, so the cap estimate errs high (contract C5).
export const CHARS_PER_TOKEN_ESTIMATE = 3.5;

// ---- Caps (contract C5) ----

// Long enough to read yesterday's numbers across a UTC rollover; short enough to self-clean.
export const DAILY_CAP_TTL_DAYS = 3;
// A month plus slack, so the key outlives the month it counts.
export const GLOBAL_CAP_TTL_DAYS = 40;
// A lock outlives any read-modify-write by far; the TTL only matters if a holder crashes.
export const LOCK_TTL_SECONDS = 60;
// 8 tries at 40 to 200 ms is about 1.5 s: short enough for an 18 s resolver budget.
export const LOCK_TRIES = 8;
export const LOCK_WAIT_MIN_MS = 40;
export const LOCK_WAIT_MAX_MS = 200;
// After this long without the lock, checkAndReserve refuses the call, and the bookkeeping writes
// (record, release) go ahead unlocked so no usage is lost.
export const LOCK_GIVE_UP_MS = 1_500;
// When the spend check still finds the lock busy, generateJSON waits this long and checks once
// more (about 2 s more in all) before failing closed as provider_error, never as cap_reached.
export const LOCK_BUSY_RETRY_MS = 300;

// ---- Answer cache (contract C6) ----

// Long enough to cover a judging month; a prompt or schema change misses the cache anyway.
export const CACHE_TTL_DAYS = 30;
// The KVS value limit is 240 KiB; stay well under it.
export const CACHE_MAX_BYTES = 200_000;

// ---- Jobs (contract C10) ----

export const JOB_QUEUE = 'kit-jobs';
// Retry delays after the first and second failure of a step; the third failure ends the job.
export const JOB_RETRY_DELAYS_S = [30, 120] as const;
export const JOB_MAX_ATTEMPTS = 3;
// The consumer timeout is 300 s; 60 s of slack before a running step counts as stalled.
export const HEARTBEAT_STALE_S = 360;
// A queued job that has not started in 10 minutes lost its event; the reaper re-sends it.
export const QUEUED_STALE_S = 600;
// A job never claimed (step 0, attempt 0) normally starts within seconds. Live (2026-12-04) the
// first push after a deploy or install failed 3 times of 3, and 600 s plus the 5-minute reaper
// cadence left a judge's first click waiting 11 to 15 minutes. So the reaper resends such a job
// after 60 s, and kit.getJob, polled every few seconds while someone watches, resends it after
// 20 s: long enough that a normally delivered event has already claimed the job, and a duplicate
// event is dropped by the claim anyway.
export const UNSTARTED_STALE_S = 60;
export const UNSTARTED_RESEND_S = 20;
// Tries for one queue push and the waits between them: about 1.5 s in all, cheap inside a
// resolver's 25 s, and it rides out a one-off push error without waiting for any resend.
export const PUSH_TRIES = 3;
export const PUSH_BACKOFF_MS = [400, 1_200] as const;
// Two re-queues are enough to ride out a platform hiccup; a third means the job is broken.
export const REAP_MAX_TIMES = 2;
// One reaper pass stays far inside its function timeout.
export const REAP_BATCH = 50;
// The SQL request limit is 1 MB; payloads above it cannot be stored.
export const JOB_PAYLOAD_MAX_BYTES = 1_000_000;
export const JOB_FAILED_MESSAGE = 'Something went wrong. Please try again.';
export const JOB_NOT_FOUND_MESSAGE = 'This job was not found.';
export const JOB_UNKNOWN_TYPE_MESSAGE = 'This app was updated; please start again.';
export const MIGRATE_JOB_TYPE = 'kit.migrate';

// ---- Evals (contract C12) ----

// Keeps a 40-item Haiku set near 60 s while staying far from rate limits on a new workspace.
export const EVAL_CONCURRENCY = 3;
// The marker only needs to outlive its UTC day.
export const EVAL_MARKER_TTL_DAYS = 2;
