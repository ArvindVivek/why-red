// Fake @forge/llm: chat() and list().
//
//   vi.mock('@forge/llm', async () => (await import('../testing/llm')).llmModule());
//   import { fakeLlm } from '../testing/llm';
//   beforeEach(() => fakeLlm.reset());
//
//   fakeLlm.reply({ choices: [...], usage: {...} });   // queue the next chat() result
//   fakeLlm.reply(new Error('boom'));                  // the next chat() rejects with it
//   fakeLlm.reply((prompt) => ({ ... }));              // compute the reply from the prompt
//   fakeLlm.calls                                      // every prompt passed to chat()
//   fakeLlm.models                                     // what list() returns
// chat() with nothing queued rejects with Error('fake llm: no reply queued').
//   fakeLlm.reply(llmApiError(429))                    // an error shaped like ForgeLlmAPIError

export interface FakeChatResponse {
  choices: { finish_reason: string; index?: number; message: { role: 'assistant'; content?: unknown; tool_calls?: unknown[] } }[];
  usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number };
}

export interface FakeModel {
  model: string;
  status: 'active' | 'deprecated';
  class: 'haiku' | 'sonnet' | 'opus';
  pricing: { inputCreditsPerMillionTokens: number; outputCreditsPerMillionTokens: number };
}

type Reply = FakeChatResponse | Error | ((prompt: Record<string, unknown>) => FakeChatResponse | Promise<FakeChatResponse>);

export class FakeForgeLlm {
  calls: Record<string, unknown>[] = [];
  models: FakeModel[] = [];
  private replies: Reply[] = [];

  reset(): void {
    this.calls = [];
    this.replies = [];
    this.models = [
      { model: 'claude-haiku-5-5', status: 'active', class: 'haiku', pricing: { inputCreditsPerMillionTokens: 100, outputCreditsPerMillionTokens: 500 } },
      { model: 'claude-sonnet-5-5', status: 'active', class: 'sonnet', pricing: { inputCreditsPerMillionTokens: 2000, outputCreditsPerMillionTokens: 10000 } },
    ];
  }

  reply(r: Reply): void {
    this.replies.push(r);
  }

  async chat(prompt: Record<string, unknown>): Promise<FakeChatResponse> {
    this.calls.push(structuredClone(prompt));
    const r = this.replies.shift();
    if (r === undefined) throw new Error('fake llm: no reply queued');
    if (r instanceof Error) throw r;
    if (typeof r === 'function') return r(prompt);
    return structuredClone(r);
  }

  async list(): Promise<{ models: FakeModel[] }> {
    return { models: structuredClone(this.models) };
  }
}

export const fakeLlm = new FakeForgeLlm();
fakeLlm.reset();

// The real error classes are not exported from the @forge/llm entry point, so kit code must
// recognize them by `name` (and `status` for API errors). These builders match the real shapes.
export function llmApiError(status: number, message = 'llm api error'): Error & { status: number; statusText: string } {
  const e = new Error(message) as Error & { status: number; statusText: string };
  e.name = 'ForgeLlmAPIError';
  e.status = status;
  e.statusText = String(status);
  return e;
}

export function promptValidationError(message = 'invalid prompt'): Error {
  const e = new Error(message);
  e.name = 'PromptValidationError';
  return e;
}

/**
 * The object to return from a vi.mock('@forge/llm') factory. The real module cannot be loaded
 * outside Forge (it reads the Forge runtime at import), so nothing here comes from it.
 */
export function llmModule() {
  return {
    chat: (prompt: Record<string, unknown>) => fakeLlm.chat(prompt),
    list: () => fakeLlm.list(),
    stream: () => Promise.reject(new Error('fake llm: stream is not used by the kit')),
  };
}
