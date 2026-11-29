// Forge LLM adapter (design 2.3, contract Part 1 adapter rules, C2, C3, C8).
//
// One HTTP-level attempt through @forge/llm. Forge LLM has no schema mode, so the answer comes
// back as a single `answer` tool call (tool_choice 'auto'); the pipeline validates it against the
// schema. Never retries, never throws, never writes a trace row or touches caps (llm/index.ts does).
// Off by default: used only when LLM_PROVIDER=forge-llm.
import type * as ForgeLlm from '@forge/llm';
import { FORGE_CREDIT_USD, costUsd } from '../config';
import { now, sleep } from '../internal/clock';
import { logWarn } from '../internal/log';
import type { AttemptOptions, AttemptResult, InternalCode, LlmAdapter, LlmRequest, LlmUsage } from '../types';
import { toClaudeSchema } from './schema';

// Added to the user turn because tool_choice 'auto' lets the model answer in plain text; the nudge
// makes a tool call the likely reply. The plain-text fallback below covers the cases it misses.
export const TOOL_NUDGE = '\n\nReturn your answer by calling the answer tool.';

const TOOL_NAME = 'answer';

// finish_reason values meaning "stopped at the token limit". The real value set is confirmed by
// spike Q4; 'length' is the OpenAI-style value Forge LLM is documented to use, the rest are
// accepted so a rename does not turn a cut-off into a parse failure.
const LENGTH_FINISH = new Set(['length', 'max_tokens', 'max_completion_tokens']);

// finish_reason values meaning "the provider declined or filtered the answer". Spike Q4 confirms
// the real shape; until then we accept the common names.
const MODERATION_FINISH = new Set(['content_filter', 'refusal', 'safety', 'moderation']);

// A moderation block can also arrive as a rejected request. Only 4xx statuses are checked, and only
// the message is matched (never logged), so a plain 400/403 keeps its normal mapping.
const MODERATION_MESSAGE = /moderat|content[ _-]?(policy|filter)|safety|blocked/i;
const MODERATION_STATUSES = new Set([400, 403, 422]);

interface ForgeToolCall { function?: { name?: unknown; arguments?: unknown } }
interface ForgeChoice { finish_reason?: unknown; message?: { content?: unknown; tool_calls?: unknown } }
interface ForgeResponse { choices?: ForgeChoice[]; usage?: { input_tokens?: number; output_tokens?: number } }

type Classified = InternalCode | 'refused';

function errorFields(e: unknown): { name: string; status: number | undefined; message: string } {
  const o = (typeof e === 'object' && e !== null ? e : {}) as { name?: unknown; status?: unknown; message?: unknown };
  return {
    name: typeof o.name === 'string' ? o.name : '',
    status: typeof o.status === 'number' ? o.status : undefined,
    message: typeof o.message === 'string' ? o.message : '',
  };
}

// Same mapping as the Claude adapter (design 2.2): 401/403 not_configured, 402 paused, 429 busy,
// 413 too_long, 5xx unavailable, network errors unavailable, anything else failed.
function classifyError(e: unknown): Classified {
  const { name, status, message } = errorFields(e);
  if (name === 'TimeoutError') return 'timeout';
  if (name === 'AbortError') return 'cancelled';
  if (status !== undefined && MODERATION_STATUSES.has(status) && MODERATION_MESSAGE.test(message)) return 'refused';
  if (name === 'PromptValidationError') return 'failed';
  if (status !== undefined) {
    if (status === 401 || status === 403) return 'not_configured';
    if (status === 402) return 'paused';
    if (status === 413) return 'too_long';
    if (status === 429) return 'busy';
    if (status >= 500) return 'unavailable';
    return 'failed';
  }
  return 'unavailable';
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = text.trim();
  // Models sometimes wrap JSON in a code fence even when told not to.
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  try {
    return { ok: true, value: JSON.parse(fenced?.[1] ?? trimmed) };
  } catch {
    return { ok: false };
  }
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => (typeof p === 'object' && p !== null && typeof (p as { text?: unknown }).text === 'string' ? (p as { text: string }).text : ''))
      .join('');
  }
  return '';
}

/** The tool-call arguments (object or JSON string), else the content as JSON, else unreadable. */
function readAnswer(choice: ForgeChoice): { ok: true; value: unknown } | { ok: false } {
  const calls = Array.isArray(choice.message?.tool_calls) ? (choice.message?.tool_calls as ForgeToolCall[]) : [];
  const call = calls.find((c) => c?.function?.name === TOOL_NAME) ?? calls[0];
  const args = call?.function?.arguments;
  if (typeof args === 'object' && args !== null) return { ok: true, value: args };
  if (typeof args === 'string') return parseJson(args);
  return parseJson(contentText(choice.message?.content));
}

// @forge/llm throws at import outside the Forge runtime, so it loads on first use. The barrel,
// and every app test or eval CLI that imports it, then loads without a mock or alias. A failed
// load (outside Forge) becomes an ordinary failed attempt.
let forgeLlmModule: Promise<typeof ForgeLlm> | undefined;
function loadForgeLlm(): Promise<typeof ForgeLlm> {
  forgeLlmModule ??= import('@forge/llm');
  return forgeLlmModule;
}

// Credits per million tokens from list(), converted with FORGE_CREDIT_USD (C8). While the rate is
// null (spike Q4 not done), or if list() fails or lacks the model, price at the Claude list price.
async function priceUsd(model: string, tokensIn: number, tokensOut: number): Promise<number> {
  if (FORGE_CREDIT_USD === null) return costUsd(model, tokensIn, tokensOut);
  try {
    const { list } = await loadForgeLlm();
    const row = (await list()).models.find((m) => m.model === model);
    if (row) {
      const { inputCreditsPerMillionTokens: inC, outputCreditsPerMillionTokens: outC } = row.pricing;
      return ((tokensIn * inC + tokensOut * outC) / 1_000_000) * FORGE_CREDIT_USD;
    }
  } catch {
    // fall through to the list price
  }
  return costUsd(model, tokensIn, tokensOut);
}

const TIMED_OUT = Symbol('timed_out');

async function attempt(req: LlmRequest, opts: AttemptOptions): Promise<AttemptResult> {
  const started = now();
  try {
    // No temperature or top_p: Forge LLM rejects both for the Claude 5.5 models (contract C3).
    const prompt = {
      model: opts.model,
      messages: [
        { role: 'system' as const, content: req.system },
        { role: 'user' as const, content: req.user + TOOL_NUDGE },
      ],
      max_completion_tokens: opts.maxOutputTokens,
      tools: [
        {
          type: 'function' as const,
          function: { name: TOOL_NAME, description: 'Return the answer', parameters: toClaudeSchema(req.schema) },
        },
      ],
      tool_choice: 'auto' as const,
    };
    // @forge/llm has no abort signal, so the timeout is a race against the kit sleep (which the
    // fake clock drives). The losing call is left to finish; its late rejection is swallowed.
    const { chat } = await loadForgeLlm();
    const call = chat(prompt) as Promise<ForgeResponse>;
    call.catch(() => undefined);
    const raced = await Promise.race([call, sleep(opts.timeoutMs).then((): typeof TIMED_OUT => TIMED_OUT)]);
    if (raced === TIMED_OUT) return { kind: 'error', code: 'timeout' };

    const tokensIn = raced.usage?.input_tokens ?? 0;
    const tokensOut = raced.usage?.output_tokens ?? 0;
    const usage: LlmUsage = {
      provider: 'forge-llm',
      model: opts.model, // the response carries no model field; the requested id is what answered
      tokensIn,
      tokensOut,
      costUsd: await priceUsd(opts.model, tokensIn, tokensOut),
      cached: false,
      ms: now() - started,
    };

    const choice = raced.choices?.[0];
    if (!choice) return { kind: 'unreadable', usage };
    const finish = typeof choice.finish_reason === 'string' ? choice.finish_reason : '';
    if (MODERATION_FINISH.has(finish)) return { kind: 'refused', usage };
    if (LENGTH_FINISH.has(finish)) return { kind: 'cut_off', usage };
    const answer = readAnswer(choice);
    return answer.ok ? { kind: 'answer', value: answer.value, usage } : { kind: 'unreadable', usage };
  } catch (e) {
    const { name, status } = errorFields(e);
    const code = classifyError(e);
    // Metadata only: the error message can echo the prompt, so it is never logged.
    logWarn('llm', 'forge-llm call failed', { code, name, status });
    if (code === 'refused') {
      return { kind: 'refused', usage: { provider: 'forge-llm', model: opts.model, tokensIn: 0, tokensOut: 0, costUsd: 0, cached: false, ms: now() - started } };
    }
    return { kind: 'error', code };
  }
}

export const forgeLlmAdapter: LlmAdapter = { provider: 'forge-llm', attempt };
