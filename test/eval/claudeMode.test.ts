import { describe, expect, it } from 'vitest';
import { budgetedLlm } from '../../src/eval/budget';
import { readLimits, record } from '../../src/kit';
import { useNodeRuntime } from '../../src/kit/testing/node';
import type { LlmProvider, LlmRequest, LlmResult } from '../../src/kit/types';

const REQ: LlmRequest = {
  job: 'sc.sameCause', tier: 'fast', system: 's', user: 'u', schema: { type: 'object' }, maxOutputTokens: 50,
};

function fakeLlm(costUsd: number, cached = false): { llm: LlmProvider; sent: () => number } {
  let sent = 0;
  return {
    llm: {
      async generateJSON<T>(): Promise<LlmResult<T>> {
        sent += 1;
        return {
          ok: true, data: { same: true } as T,
          usage: { provider: 'claude', model: 'claude-haiku-5-5', tokensIn: 100, tokensOut: 10, costUsd, cached, ms: 5 },
        };
      },
    },
    sent: () => sent,
  };
}

describe('eval CLI Claude mode', () => {
  it('stops calling the model once the run has spent its budget, answering cap_reached', async () => {
    const inner = fakeLlm(0.2);
    const b = budgetedLlm(inner.llm, 0.45);
    for (let i = 0; i < 3; i += 1) expect((await b.llm.generateJSON(REQ)).ok).toBe(true);
    expect(await b.llm.generateJSON(REQ)).toEqual({ ok: false, reason: 'cap_reached' });
    expect(inner.sent()).toBe(3);
    expect(b.calls()).toBe(3);
    expect(b.spentUsd()).toBeCloseTo(0.6);
  });

  it('does not count a kit cache hit as a billed call', async () => {
    const b = budgetedLlm(fakeLlm(0, true).llm, 0.45);
    await b.llm.generateJSON(REQ);
    expect(b.calls()).toBe(0);
    expect(b.spentUsd()).toBe(0);
  });

  // The rc1 shims lacked a working cap write, so every call logged "cap record failed". Under vitest the kit is in
  // strict mode, where a failed cap write throws KitCapError, so this passing means the caps really count.
  it('the kit node runtime records spend in the kit caps', async () => {
    const runtime = useNodeRuntime({ installId: 'eval-test' });
    try {
      const before = await readLimits('eval-test');
      await record('eval-test', {
        provider: 'claude', model: 'claude-haiku-5-5', tokensIn: 100, tokensOut: 10, costUsd: 0.001, cached: false, ms: 5,
      });
      expect((await readLimits('eval-test')).usedTokens).toBe(before.usedTokens + 110);
    } finally {
      runtime.restore();
    }
  });
});
