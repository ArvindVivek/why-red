// The Claude adapter (contract C3): one Messages API call per attempt, structured outputs only.
// It never retries, never writes trace rows, never touches caps or the cache, and never throws:
// every failure comes back as an AttemptResult. Logs carry metadata only (CLAUDE.md rule 2).
import Anthropic from '@anthropic-ai/sdk';
import type { MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/messages';
import { fetch as forgeFetch } from '../internal/runtime';
import {
  ANTHROPIC_ENDPOINT,
  ANTHROPIC_VERSION,
  FAST_EFFORT,
  SERVER_FALLBACK_BETA,
  SMART_EFFORT,
  SMART_SERVER_FALLBACK,
  THINKING_HEADROOM,
  costUsd,
  readEnv,
} from '../config';
import { now } from '../internal/clock';
import { logSafe, logWarn } from '../internal/log';
import type { AttemptOptions, AttemptResult, InternalCode, LlmAdapter, LlmRequest, LlmUsage } from '../types';
import { codeFromError } from './claude-errors';
import { toClaudeSchema } from './schema';

/** The body and extra headers of one Messages API call. */
export interface ClaudeRequest {
  body: Record<string, unknown>;
  headers: Record<string, string>;
}

/** The parts of a Messages API reply the adapter reads. */
export interface ClaudeReply {
  model?: string;
  stop_reason?: string | null;
  stop_details?: { type?: string; category?: string | null } | null;
  content?: { type: string; text?: string }[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  };
}

/**
 * The exact request for one attempt (contract C3). The fast tier (Haiku) runs with thinking
 * disabled and the answer budget as max_tokens. The smart tier (Sonnet) keeps adaptive thinking,
 * which counts toward max_tokens, so it gets THINKING_HEADROOM on top, plus the server-side
 * refusal fallback. Never temperature, top_p, top_k, tool_choice or an assistant prefill.
 */
export function buildRequest(req: LlmRequest, opts: AttemptOptions): ClaudeRequest {
  const smart = req.tier === 'smart';
  const format = { type: 'json_schema', schema: toClaudeSchema(req.schema) };
  const body: Record<string, unknown> = {
    model: opts.model,
    max_tokens: smart ? opts.maxOutputTokens + THINKING_HEADROOM : opts.maxOutputTokens,
    system: req.system,
    messages: [{ role: 'user', content: req.user }],
    output_config: { effort: smart ? SMART_EFFORT : FAST_EFFORT, format },
  };
  if (!smart) body.thinking = { type: 'disabled' };
  const headers: Record<string, string> = { 'anthropic-version': ANTHROPIC_VERSION };
  if (smart && SMART_SERVER_FALLBACK) {
    body.fallbacks = 'default';
    headers['anthropic-beta'] = SERVER_FALLBACK_BETA;
  }
  return { body, headers };
}

/** The JSON answer text: the text blocks after the last thinking block, joined. */
function answerText(content: ClaudeReply['content']): string | undefined {
  const blocks = content ?? [];
  let start = 0;
  blocks.forEach((b, i) => {
    if (b.type === 'thinking' || b.type === 'redacted_thinking') start = i + 1;
  });
  const text = blocks
    .slice(start)
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('');
  return text.trim() === '' ? undefined : text;
}

function usageOf(reply: ClaudeReply, requestedModel: string, startedMs: number): LlmUsage {
  const u = reply.usage ?? {};
  // Claude reports cache reads and writes apart from input_tokens; all three are prompt tokens.
  const tokensIn = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  const tokensOut = u.output_tokens ?? 0;
  // After a server-side fallback, the model that answered is not the one asked for.
  const model = reply.model || requestedModel;
  return { provider: 'claude', model, tokensIn, tokensOut, costUsd: costUsd(model, tokensIn, tokensOut), cached: false, ms: now() - startedMs };
}

/** Turns a reply into an AttemptResult. stop_reason is checked before any content is read. */
export function readResponse(reply: ClaudeReply, requestedModel: string, startedMs: number): AttemptResult {
  const usage = usageOf(reply, requestedModel, startedMs);
  if (reply.stop_reason === 'refusal') {
    logSafe('llm', 'claude declined', { model: usage.model, category: reply.stop_details?.category ?? 'none' });
    return { kind: 'refused', usage };
  }
  if (reply.stop_reason === 'max_tokens' || reply.stop_reason === 'model_context_window_exceeded') return { kind: 'cut_off', usage };
  const text = answerText(reply.content);
  if (text === undefined) return { kind: 'unreadable', usage };
  try {
    return { kind: 'answer', value: JSON.parse(text) as unknown, usage };
  } catch {
    return { kind: 'unreadable', usage };
  }
}

// The SDK takes a base URL and adds /v1/messages itself.
const BASE_URL = ANTHROPIC_ENDPOINT.replace(/\/v1\/messages$/, '');

/**
 * The only code that knows how the request travels (path A: the Anthropic SDK over Forge's
 * fetch). Swapping to a hand-written fetch client changes this function only. It throws on any
 * failure; codeFromError maps what it throws.
 */
async function sendMessage(apiKey: string, request: ClaudeRequest, signal: AbortSignal, timeoutMs: number): Promise<ClaudeReply> {
  const client = new Anthropic({
    apiKey,
    baseURL: BASE_URL,
    fetch: forgeFetch as unknown as typeof globalThis.fetch,
    // The pipeline owns retries (contract C2); a hidden SDK retry would double-spend.
    maxRetries: 0,
  });
  const reply = await client.messages.create(request.body as unknown as MessageCreateParamsNonStreaming, {
    headers: request.headers,
    signal,
    timeout: timeoutMs,
  });
  return reply as unknown as ClaudeReply;
}

function statusOf(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

export const claudeAdapter: LlmAdapter = {
  provider: 'claude',
  async attempt(req: LlmRequest, opts: AttemptOptions): Promise<AttemptResult> {
    const env = readEnv();
    if (!env.apiKey) {
      logWarn('llm', 'claude has no API key', { job: req.job });
      return { kind: 'error', code: 'not_configured' };
    }
    const startedMs = now();
    const controller = new AbortController();
    let timedOut = false;
    // A deadline, not a wait: it aborts the call in flight, so it uses a real timer.
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, opts.timeoutMs);
    try {
      const request = buildRequest(req, opts);
      const reply = await sendMessage(env.apiKey, request, controller.signal, opts.timeoutMs);
      return readResponse(reply, opts.model, startedMs);
    } catch (err) {
      const code: InternalCode = timedOut ? 'timeout' : codeFromError(err);
      logWarn('llm', 'claude call failed', { job: req.job, model: opts.model, code, status: statusOf(err) });
      return { kind: 'error', code };
    } finally {
      clearTimeout(timer);
    }
  },
};
