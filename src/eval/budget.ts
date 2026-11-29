// The eval CLI's spend guard around the kit's LLM provider. Once a run has spent `maxUsd`, every further call
// answers cap_reached without reaching the model, and claudeCauseAi then gives the rules answer.
import type { LlmProvider, LlmRequest, LlmResult } from '../kit/types';

export interface BudgetedLlm {
  llm: LlmProvider;
  /** Dollars spent on billed (non-cached) calls so far. */
  spentUsd(): number;
  /** Billed model calls so far; a kit cache hit is not one. */
  calls(): number;
}

export function budgetedLlm(inner: LlmProvider, maxUsd: number): BudgetedLlm {
  let spent = 0;
  let calls = 0;
  return {
    llm: {
      async generateJSON<T>(req: LlmRequest): Promise<LlmResult<T>> {
        if (spent >= maxUsd) return { ok: false, reason: 'cap_reached' };
        const res = await inner.generateJSON<T>(req);
        if (res.ok && !res.usage.cached) {
          spent += res.usage.costUsd;
          calls += 1;
        }
        return res;
      },
    },
    spentUsd: () => spent,
    calls: () => calls,
  };
}
