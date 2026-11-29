import { describe, expect, it } from 'vitest';
import { budgetedLlm } from '../../src/eval/budget';
import { kvs } from '../../src/eval/shims/kvs';
import { sql } from '../../src/eval/shims/sql';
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

  it('the KVS stand-in supports what the kit cache, lock and caps use', async () => {
    await kvs.set('t:lock', 1, { keyPolicy: 'FAIL_IF_EXISTS' });
    await expect(kvs.set('t:lock', 2, { keyPolicy: 'FAIL_IF_EXISTS' })).rejects.toThrow();
    await kvs.transact().set('t:a', { n: 1 }, undefined, { ttl: 1 }).set('t:b', { n: 2 }).execute();
    expect(await kvs.get('t:a')).toEqual({ n: 1 });
    expect(await kvs.get('t:b')).toEqual({ n: 2 });
    await kvs.delete('t:lock');
    expect(await kvs.get('t:lock')).toBeUndefined();
  });

  it('the SQL stand-in accepts the kit trace insert', async () => {
    await expect(sql.prepare('INSERT INTO kit_ai_call (a) VALUES (?)').bindParams(1).execute()).resolves.toEqual({ rows: [] });
  });
});
