import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setKitRuntime } from '../../src/kitAdapter';
import { BRAND } from '../../src/brand';
import { SEED_CHUNK, SEED_JOB } from '../../src/seed/seedJob';
import { SEED_KEYS_KV, UNSEED_JOB } from '../../src/seed/unseed';
import { loadWeek } from '../../src/seed/weeks';
import { seedHarness } from './seedHarness';

const WEEK_A = loadWeek('A')!;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setKitRuntime(null);
  vi.restoreAllMocks();
});

describe('sc.seed', () => {
  it('defines setup, one step per chunk of 25, then comments; sc.unseed is one step', () => {
    const { jobs } = seedHarness();
    const steps = jobs.types.get(SEED_JOB)!.map((s) => s.name);
    expect(steps).toHaveLength(1 + Math.ceil(WEEK_A.payloads.length / SEED_CHUNK) + 1);
    expect(steps[0]).toBe('Making the sample project');
    expect(steps[1]).toBe('Loading sample builds, part 1 of 10');
    expect(steps.at(-1)).toBe('Posting comments');
    expect(jobs.types.get(UNSEED_JOB)!.map((s) => s.name)).toEqual(['Removing sample data']);
  });

  it('makes the SHOP project and 10 work items under the seed tag, then files the 5 sample issues there', async () => {
    // The site has no project set: sample issues still go to the sample project.
    const { store, jira, projects, seed } = seedHarness();
    await seed('A');
    expect(projects).toEqual(['SHOP']);
    expect(jira.kitState.seedTags.every((t) => t === BRAND.seedTag)).toBe(true);
    const workItems = [...jira.kitState.issues.entries()].filter(([k]) => k.startsWith('sc-wi-'));
    expect(workItems).toHaveLength(10);
    expect(workItems.every(([, v]) => v.fields.projectKey === 'SHOP' && v.fields.issueType === 'Task')).toBe(true);
    const bugs = [...jira.kitState.issues.values()].filter((v) => v.fields.issueType === 'Bug');
    expect(bugs).toHaveLength(5);
    expect(bugs.every((b) => b.fields.projectKey === 'SHOP')).toBe(true);
    expect((await store.runs({})).length).toBe(WEEK_A.payloads.length);
    expect((await store.causes()).filter((c) => c.jiraKey !== null)).toHaveLength(5);
  });

  it('rewrites every branch key to the real work item key', async () => {
    const { store, jira, kv, seed } = seedHarness();
    await seed('A');
    const real = (kv.data.get(SEED_KEYS_KV) as { keys: Record<string, string> }).keys;
    expect(real['SHOP-142']).toBe(jira.kitState.issues.get('sc-wi-142')!.key);
    const runKeys = new Set((await store.runs({})).map((r) => r.workItemKey).filter((k) => k !== null));
    expect([...runKeys].sort()).toEqual(Object.values(real).sort());
    for (const sample of Object.keys(real)) expect(runKeys.has(sample)).toBe(false);
    const coupon = await store.runs({ workItemKey: real['SHOP-142'] });
    expect(coupon.length).toBeGreaterThan(0);
    expect(coupon.every((r) => r.branch === `feature/${real['SHOP-142']}-coupon-field`)).toBe(true);
  });

  it('a second load is a no-op: no new runs, issues, comments or Jira create calls', async () => {
    const { store, jira, jobs, seed } = seedHarness();
    await seed('A');
    const before = {
      runs: (await store.runs({})).length, failures: (await store.failures({})).length,
      issues: jira.kitState.issues.size, comments: jira.kitState.comments.size, causes: (await store.causes()).length,
    };
    const callsBefore = jira.kitState.issueCalls;
    const second = await seed('A');
    expect({
      runs: (await store.runs({})).length, failures: (await store.failures({})).length,
      issues: jira.kitState.issues.size, comments: jira.kitState.comments.size, causes: (await store.causes()).length,
    }).toEqual(before);
    // Only the 10 work item look-ups run again; no issue for a cause is attempted.
    expect(jira.kitState.issueCalls - callsBefore).toBe(10);
    const state = jobs.jobs.find((j) => j.id === second)!.state as { processed: number; duplicates: number };
    expect(state).toMatchObject({ processed: 0, duplicates: WEEK_A.payloads.length });
  });

  it('posts the due comments at the newest event time, with the seed tag', async () => {
    const { jira, jobs, seed } = seedHarness();
    const id = await seed('A');
    const state = jobs.jobs.find((j) => j.id === id)!.state as { newestAt: string };
    const newest = WEEK_A.payloads.map((p) => p.startedAt).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
    expect(state.newestAt).toBe(newest);
    expect(jira.kitState.comments.size).toBeGreaterThan(0);
    // One scope for the project and work items, then one per sample issue and one per comment.
    expect(jira.kitState.seedTags).toHaveLength(1 + 5 + jira.kitState.comments.size);
  });

  it('fails plainly for a week that is not bundled, before touching Jira', async () => {
    const { jira, projects, seed } = seedHarness({ loadWeek: () => null });
    await expect(seed('B')).rejects.toThrow(/week B is not bundled/);
    expect(projects).toEqual([]);
    expect(jira.kitState.issues.size).toBe(0);
  });

  it('loading the other week first removes the loaded one (hold-out replaces Week A)', async () => {
    const weekB = { ...WEEK_A, week: 'B' as const, source: 'weekB' as const, payloads: WEEK_A.payloads.slice(0, 30) };
    const { store, removals, seed } = seedHarness({ loadWeek: (w) => (w === 'A' ? WEEK_A : weekB) });
    await seed('A');
    await seed('B');
    expect(removals).toEqual([BRAND.seedTag]);
    const sources = new Set((await store.runs({})).map((r) => r.source));
    expect([...sources]).toEqual(['weekB']);
  });
});
