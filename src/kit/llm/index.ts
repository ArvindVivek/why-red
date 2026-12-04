// The one pipeline every model call goes through (design section 2.1, contract C2 to C9). The
// adapters turn one attempt into an AttemptResult; everything else lives here: the gates, the
// cache, the caps, the timeouts, the single retry, the schema check, the trace rows and the eval
// report. generateJSON never throws: every failure is one of the six frozen reasons, and the
// detail goes only to the log (rule 5). No prompt or answer text is ever logged (rule 2).
import { capFailure, checkAndReserve, KitCapError, record, release } from '../caps';
import {
  aiIsOn,
  CHARS_PER_TOKEN_ESTIMATE,
  costUsd,
  CUT_OFF_RETRY_FACTOR,
  JOB_ATTEMPT_TIMEOUT_MS,
  LOCK_BUSY_RETRY_MS,
  readEnv,
  RESOLVER_ATTEMPT_TIMEOUT_MS,
  ROVO_ATTEMPT_MAX_MS,
  ROVO_MIN_RETRY_MS,
  THINKING_HEADROOM,
} from '../config';
import { now, sleep } from '../internal/clock';
import { currentJob, currentRovoDeadline, reportPrompt } from '../internal/context';
import { getAiEnabled } from '../ai-switch';
import { callPromptHash } from '../internal/hash';
import { getInstallId } from '../internal/install';
import { logSafe, logWarn } from '../internal/log';
import type { AttemptResult, InternalCode, LlmAdapter, LlmProvider, LlmRequest, LlmResult, LlmUsage } from '../types';
import { cacheKvsKey, readCache, writeCache } from './cache';
import { claudeAdapter } from './claude';
import { forgeLlmAdapter } from './forge-llm';
import { schemaMismatches, strictSchemaProblems } from './schema';
import { inputHash, writeTrace, type FailReason } from './trace';

// Invalid output gets exactly one retry (contract C2, C7): the first try plus one.
const MAX_ATTEMPTS = 2;
// The corrective line names at most this many failing paths, so a badly wrong answer cannot
// blow up the retry prompt; the model only needs a pointer to what to fix.
const MAX_FIX_PATHS = 10;

type ProviderId = LlmAdapter['provider'];

/** Picks the adapter from LLM_PROVIDER; the variable is read again on every generateJSON call. */
export function getLlm(): LlmProvider {
  return { generateJSON: <T>(req: LlmRequest) => generateJSON<T>(req) };
}

function fail(reason: FailReason): { ok: false; reason: FailReason } {
  return { ok: false, reason };
}

// The AI path logs the error name only, never its message (unlike errorFields elsewhere): a
// JSON.parse or SDK error message can quote the model's answer (CLAUDE.md rule 2).
function errorName(e: unknown): string {
  const name = (e as { name?: unknown } | null)?.name;
  return typeof name === 'string' ? name : 'Error';
}

async function generateJSON<T>(req: LlmRequest): Promise<LlmResult<T>> {
  try {
    return await runPipeline<T>(req);
  } catch (e) {
    if (e instanceof KitCapError) throw e;   // strict mode only: a cap must never drop silently
    logWarn('llm', 'unexpected error', { job: req?.job, error: errorName(e) });
    return fail('provider_error');
  }
}

/** Caps bookkeeping after an attempt. In production a failure never turns a good answer into a failure. */
async function bookkeeping(what: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    capFailure(what, e);
  }
}

/** estTokens (contract C5): ceil((system + user characters) / 3.5) + the max_tokens sent. */
function inputEstimate(req: LlmRequest): number {
  return Math.ceil((req.system.length + req.user.length) / CHARS_PER_TOKEN_ESTIMATE);
}

function sumUsage(total: LlmUsage | undefined, u: LlmUsage): LlmUsage {
  if (!total) return { ...u, cached: false };
  return {
    provider: u.provider,
    model: u.model,   // the model that answered last
    tokensIn: total.tokensIn + u.tokensIn,
    tokensOut: total.tokensOut + u.tokensOut,
    costUsd: total.costUsd + u.costUsd,
    cached: false,
    ms: total.ms + u.ms,
  };
}

type Verdict =
  | { kind: 'ok'; data: unknown }
  | { kind: 'retry'; fix: string; cutOff: boolean }
  | { kind: 'stop'; reason: FailReason; code?: InternalCode };

/** What one attempt means for the call (contract C2). */
function judge(result: AttemptResult, req: LlmRequest): Verdict {
  switch (result.kind) {
    case 'answer': {
      const paths = schemaMismatches(result.value, req.schema);
      if (paths.length === 0) return { kind: 'ok', data: result.value };
      logSafe('llm', 'answer did not match the schema', { job: req.job, count: paths.length, paths: paths.join(',') });
      // Each entry is a path plus the rule it broke ('$.items[2].kind: ...'), never a value.
      const shown = paths.slice(0, MAX_FIX_PATHS).join('; ');
      return { kind: 'retry', cutOff: false, fix: `Your last answer did not match the required format: ${shown}. Reply again.` };
    }
    case 'unreadable':
      return { kind: 'retry', cutOff: false, fix: 'Your last answer was not valid JSON. Reply again with JSON only.' };
    case 'cut_off':
      return { kind: 'retry', cutOff: true, fix: 'Your last answer was cut off before it ended. Reply again, more briefly.' };
    case 'refused':
      return { kind: 'stop', reason: 'refused' };
    case 'error':
      return { kind: 'stop', reason: result.code === 'timeout' ? 'timeout' : 'provider_error', code: result.code };
  }
}

async function runPipeline<T>(req: LlmRequest): Promise<LlmResult<T>> {
  // 1. AI off (no network). The second test is implied by aiIsOn; it narrows the provider type.
  const env = readEnv();
  if (!aiIsOn(env) || env.provider === 'off') {
    logSafe('llm', 'ai is off', { job: req.job, provider: env.provider });
    return fail('ai_off');
  }
  // 1b. The per-site switch a site admin set (contract C18), read only when the variable allows AI.
  if (!(await getAiEnabled())) {
    logSafe('llm', 'ai is off for this site', { job: req.job });
    return fail('ai_off');
  }

  // 2. The schema must be in the strict subset (contract C4), checked before any call.
  const problems = strictSchemaProblems(req.schema);
  if (problems.length > 0) {
    logWarn('llm', 'schema is not strict', { job: req.job, problems: problems.join('; ') });
    return fail('invalid_output');
  }

  // 3. The smart tier only runs inside a job step (contract C7).
  const job = currentJob();
  if (req.tier === 'smart' && !job) {
    logWarn('llm', 'smart tier needs a job', { job: req.job });
    return fail('provider_error');
  }

  const provider: ProviderId = env.provider;
  const adapter = provider === 'claude' ? claudeAdapter : forgeLlmAdapter;
  const model = req.tier === 'fast' ? env.modelFast : env.modelSmart;
  const installId = getInstallId();
  const promptHash = callPromptHash(model, req.system, req.schema);   // contract C12
  const hashIn = inputHash(req.system, req.user);
  const started = now();

  // 4. Cache hit: no cap check, no call, cost 0, still a trace row (contract C6).
  const cacheKey = req.cacheKey
    ? cacheKvsKey({ job: req.job, model, system: req.system, schema: req.schema, cacheKey: req.cacheKey })
    : undefined;
  if (cacheKey) {
    const hit = await readCache(cacheKey);
    if (hit.hit) {
      const usage: LlmUsage = { provider, model, tokensIn: 0, tokensOut: 0, costUsd: 0, cached: true, ms: now() - started };
      await writeTrace({ installId, job: req.job, inputHash: hashIn, usage, ok: true, reason: null });
      reportPrompt(promptHash, usage);
      return { ok: true, data: hit.data as T, usage };
    }
  }

  // Sonnet on Claude gets THINKING_HEADROOM added by the adapter, so the reservation counts it too.
  const headroom = provider === 'claude' && req.tier === 'smart' ? THINKING_HEADROOM : 0;
  const deadline = job ? undefined : currentRovoDeadline();

  let total: LlmUsage | undefined;
  let attemptReq = req;
  let maxOut = req.maxOutputTokens;
  let lastReason: FailReason = 'invalid_output';

  const finish = (reason: FailReason): LlmResult<T> => {
    if (total) reportPrompt(promptHash, total);
    return fail(reason);
  };

  for (let n = 1; n <= MAX_ATTEMPTS; n++) {
    // C7: the per-attempt timeout, and in a Rovo action the 45 s call budget.
    let timeoutMs: number;
    if (job) timeoutMs = JOB_ATTEMPT_TIMEOUT_MS;
    else if (deadline !== undefined) {
      const left = deadline - now();
      if (n > 1 && left < ROVO_MIN_RETRY_MS) {
        logSafe('llm', 'retry skipped, too little time left', { job: req.job, leftMs: left });
        return finish(lastReason);
      }
      if (left <= 0) {
        logSafe('llm', 'no time left in the rovo action', { job: req.job });
        return finish('timeout');
      }
      timeoutMs = Math.min(ROVO_ATTEMPT_MAX_MS, left);
    } else timeoutMs = RESOLVER_ATTEMPT_TIMEOUT_MS;

    // 5. Reserve before the call; record and release after it (contract C5).
    const inEst = inputEstimate(attemptReq);
    const est = inEst + maxOut + headroom;
    let allowed: boolean;
    let busy: true | undefined;
    try {
      ({ allowed, busy } = await checkAndReserve(installId, est));
      // A busy spend lock is contention, not a spent budget: wait a moment and ask once more.
      if (busy) {
        await sleep(LOCK_BUSY_RETRY_MS);
        ({ allowed, busy } = await checkAndReserve(installId, est));
      }
    } catch (e) {
      capFailure('cap check', e);
      return finish('provider_error');   // production: fail closed, no unchecked call
    }
    if (busy) {
      // Still busy: fail closed without a call, and never say the budget is spent.
      logSafe('llm', 'spend lock busy; no call made', { job: req.job });
      return finish('provider_error');
    }
    if (!allowed) {
      logSafe('llm', 'cap reached', { job: req.job });
      return finish('cap_reached');
    }

    // 6. One HTTP call. Adapters never throw; a throw here is treated as an unknown failure.
    const attemptStart = now();
    let result: AttemptResult;
    try {
      result = await adapter.attempt(attemptReq, { model, maxOutputTokens: maxOut, timeoutMs });
    } catch (e) {
      logWarn('llm', 'adapter threw', { job: req.job, provider, error: errorName(e) });
      result = { kind: 'error', code: 'failed' };
    }

    // A timeout with no usage counts the input estimate as used, erring toward over-counting (C5).
    let usage = result.usage;
    if (!usage && result.kind === 'error' && result.code === 'timeout') {
      usage = { provider, model, tokensIn: inEst, tokensOut: 0, costUsd: costUsd(model, inEst, 0), cached: false, ms: now() - attemptStart };
    }
    const recorded = usage;
    if (recorded) {
      await bookkeeping('cap record', () => record(installId, recorded));
      total = sumUsage(total, recorded);
    }
    await bookkeeping('cap release', () => release(installId, est));

    const verdict = judge(result, req);
    const traceUsage: LlmUsage = recorded ?? {
      provider, model, tokensIn: 0, tokensOut: 0, costUsd: 0, cached: false, ms: now() - attemptStart,
    };
    await writeTrace({
      installId,
      job: req.job,
      inputHash: hashIn,
      usage: traceUsage,
      ok: verdict.kind === 'ok',
      reason: verdict.kind === 'ok' ? null : verdict.kind === 'stop' ? verdict.reason : 'invalid_output',
      code: verdict.kind === 'stop' ? verdict.code : undefined,
    });

    if (verdict.kind === 'ok') {
      // 8. Valid: cache it, report it, return the summed usage.
      const sum = total ?? traceUsage;
      if (cacheKey) await writeCache(cacheKey, verdict.data);
      reportPrompt(promptHash, sum);
      return { ok: true, data: verdict.data as T, usage: sum };
    }
    if (verdict.kind === 'stop') return finish(verdict.reason);

    // 7. Invalid, unreadable or cut off: one retry with a corrective line (paths only, no values).
    lastReason = 'invalid_output';
    attemptReq = { ...req, user: `${req.user}\n\n${verdict.fix}` };
    maxOut = verdict.cutOff ? Math.ceil(req.maxOutputTokens * CUT_OFF_RETRY_FACTOR) : req.maxOutputTokens;
  }
  return finish(lastReason);
}
