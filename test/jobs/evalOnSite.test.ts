import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { setKitRuntime, type KitRuntime } from '../../src/kitAdapter';
import { rulesHash } from '../../src/engine/rulesHash';
import {
  EVAL_ON_SITE_JOB, evalIdemKey, evalSetId, onSiteEval, registerEvalOnSite, runEvalOnSite,
} from '../../src/jobs/evalOnSite';
import { loadWeek } from '../../src/seed/weeks';
import { makeFakeJobs } from './fakeJobs';
import { memoryKv } from '../seed/seedHarness';

const BUNDLED = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../eval/results/weekA.rules.json', import.meta.url)), 'utf8',
)) as { metrics: Record<string, number> };

function fakeEvalKit() {
  const calls: { setId: string; items: { input: string; label: string }[]; metrics: Record<string, number> }[] = [];
  const runtime: Partial<KitRuntime> = {
    async runEval(setId, items, run, score) {
      const pairs = [];
      for (const i of items) pairs.push({ predicted: await run(i.input), label: i.label });
      const metrics = score(pairs);
      calls.push({ setId, items: items as { input: string; label: string }[], metrics });
      return { setId, n: items.length, metrics, labelsHash: 'l', promptHash: 'p', ranAt: '2026-12-08T09:00:00.000Z' };
    },
  };
  return { runtime, calls };
}

afterEach(() => setKitRuntime(null));

describe('sc.evalOnSite', () => {
  it('scores Week A on site with the same numbers as the committed npm run eval result', async () => {
    const k = fakeEvalKit();
    setKitRuntime(k.runtime);
    const view = await runEvalOnSite('A', { kv: memoryKv(), frozen: () => false });
    expect(view).toMatchObject({
      precision: BUNDLED.metrics.precision, recall: BUNDLED.metrics.recall,
      causesFound: BUNDLED.metrics.causesFound, causesTotal: 6, wrongNotYours: 0,
      onSite: true, frozen: false, rulesHash: rulesHash(), ranAt: '2026-12-08T09:00:00.000Z',
    });
    expect(view.perCause).toHaveLength(6);
  });

  it('records one kit eval item per labeled build under set weekA, with the set-level metrics', async () => {
    const k = fakeEvalKit();
    setKitRuntime(k.runtime);
    await runEvalOnSite('A', { kv: memoryKv(), frozen: () => false });
    expect(k.calls).toHaveLength(1);
    expect(k.calls[0].setId).toBe('weekA');
    // One item per labeled build in the truth file.
    expect(k.calls[0].items).toHaveLength(Object.keys(loadWeek('A')!.truth.failures).length);
    expect(k.calls[0].metrics).toMatchObject({ precision: 1, recall: 1, causesFound: 6, redBuilds: 135, aiCalls: 0 });
  });

  it('saves the page view in KVS (kit finding l) so the overview can read it back', async () => {
    setKitRuntime(fakeEvalKit().runtime);
    const kv = memoryKv();
    expect(await onSiteEval(kv, 'A')).toBeNull();
    const view = await runEvalOnSite('A', { kv, frozen: () => true });
    expect(await onSiteEval(kv, 'A')).toEqual(view);
    expect(view.frozen).toBe(true);
  });

  it('fails plainly for a week that is not bundled yet, and records nothing', async () => {
    const k = fakeEvalKit();
    setKitRuntime(k.runtime);
    await expect(runEvalOnSite('B', { kv: memoryKv(), frozen: () => false })).rejects.toThrow(/week B/);
    expect(k.calls).toHaveLength(0);
  });

  it('uses set ids weekA and weekB and one idempotency key per week per UTC day', () => {
    expect(evalSetId('A')).toBe('weekA');
    expect(evalSetId('B')).toBe('weekB');
    expect(evalIdemKey('A', Date.parse('2026-12-08T23:59:00Z'))).toBe('eval:A:2026-12-08');
    expect(evalIdemKey('A', Date.parse('2026-12-09T00:01:00Z'))).toBe('eval:A:2026-12-09');
  });

  it('runs as a one-step job through the kit runner', async () => {
    const k = fakeEvalKit();
    const jobs = makeFakeJobs();
    setKitRuntime({ ...k.runtime, ...jobs.runtime });
    const kv = memoryKv();
    registerEvalOnSite({ kv, frozen: () => false });
    const { jobId } = await jobs.runtime.enqueue!(EVAL_ON_SITE_JOB, { week: 'A' }, evalIdemKey('A', Date.now()));
    const state = await jobs.run(jobId);
    expect(state).toMatchObject({ precision: 1, onSite: true });
    expect(await onSiteEval(kv, 'A')).not.toBeNull();
  });
});
