import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IngestPayload } from '../../src/contracts';
import { setKitRuntime } from '../../src/kitAdapter';
import { rulesOnlyCauseAi } from '../../src/ai/rulesOnlyCauseAi';
import { ingestPayload, PROCESS_RUN_JOB } from '../../src/ingest/ingestPayload';
import { applyCreates, createsOf, refreshVerdicts, registerProcessRun } from '../../src/jobs/processRun';
import { makeRetention } from '../../src/jobs/retention';
import { DEFAULT_SETTINGS, type AppSettings } from '../../src/settings';
import { memoryStore } from '../../src/store/memoryStore';
import { sqlStore } from '../../src/store/sqlStore';
import { sqliteClient } from '../store/sqliteClient';
import { makeFakeKit } from '../jira/fakeStore';
import { makeFakeJobs } from './fakeJobs';
import { livePayload } from '../ingest/payloads';

const WEEK_A: IngestPayload[] = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../seed/weekA/payloads.json', import.meta.url)), 'utf8'),
);
const SHOP: AppSettings = { ...DEFAULT_SETTINGS, projectKey: 'SHOP' };

function setup(settings: AppSettings = SHOP, store = memoryStore()) {
  const jira = makeFakeKit();
  const jobs = makeFakeJobs();
  setKitRuntime({ ...jira.runtime, ...jobs.runtime });
  registerProcessRun({
    getStore: async () => store, getSettings: async () => settings, getCauseAi: () => rulesOnlyCauseAi(),
  });
  return { store, jira, jobs };
}

async function ingestAll(store: ReturnType<typeof memoryStore>, payloads: IngestPayload[]): Promise<void> {
  for (const p of payloads) await ingestPayload(p, 'weekA', { store });
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setKitRuntime(null);
  vi.restoreAllMocks();
});

describe('sc.processRun', () => {
  it('defines one job type with the read step then the issue step', () => {
    const { jobs } = setup();
    expect(jobs.types.get(PROCESS_RUN_JOB)?.map((s) => s.name)).toEqual(['Reading the build', 'Filing Jira issues']);
  });

  it('replays Week A through the queue: 5 issues, one per real cause, and every red build gets a verdict', async () => {
    const { store, jira, jobs } = setup();
    for (const p of WEEK_A) {
      const out = await ingestPayload(p, 'weekA', { store });
      if (out.status === 'queued') await jobs.run(out.jobId);
    }
    expect(jobs.jobs).toHaveLength(WEEK_A.length);
    expect(jira.kitState.issues.size).toBe(5);
    const filed = (await store.causes()).filter((c) => c.jiraKey !== null);
    expect(filed).toHaveLength(5);
    expect(new Set(filed.map((c) => c.jiraKey)).size).toBe(5);
  });

  it('recomputes verdicts after the issue is filed, so the next step names it (finding 1)', async () => {
    const { store, jobs } = setup();
    for (const p of WEEK_A) {
      const out = await ingestPayload(p, 'weekA', { store });
      if (out.status === 'queued') await jobs.run(out.jobId);
    }
    const causes = await store.causes();
    const keys = [...new Set((await store.runs({})).map((r) => r.workItemKey).filter((k): k is string => k !== null))];
    let follows = 0;
    for (const k of keys) {
      const v = await store.latestVerdict(k);
      if (!v || v.verdict === 'passing') continue;
      for (const id of v.causeIds) {
        const key = causes.find((c) => c.id === id)?.jiraKey;
        if (key && v.nextStep.includes(`Follow ${key}.`)) follows += 1;
      }
    }
    expect(follows).toBeGreaterThan(0);
  });

  it('asks for a search sync after each build, and a failed request never fails the job', async () => {
    const { store, jobs } = setup();
    const onCausesChanged = vi.fn(async () => { throw new Error('kvs down'); });
    registerProcessRun({
      getStore: async () => store, getSettings: async () => SHOP, getCauseAi: () => rulesOnlyCauseAi(), onCausesChanged,
    });
    await ingestAll(store, WEEK_A.slice(0, 3));
    await jobs.runAll();
    expect(jobs.jobs.every((j) => j.done)).toBe(true);
    expect(onCausesChanged).toHaveBeenCalledTimes(3);
  });

  it('files nothing and logs when no Jira project is set yet', async () => {
    const { store, jira, jobs } = setup(DEFAULT_SETTINGS);
    await ingestAll(store, WEEK_A);
    await jobs.runAll();
    expect(jira.kitState.issueCalls).toBe(0);
    expect((await store.causes()).every((c) => c.jiraKey === null)).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('no Jira project is set'));
  });

  it('a retried issue step files no second issue', async () => {
    const { store, jira, jobs } = setup();
    let lastWithCreate: string | null = null;
    for (const p of WEEK_A) {
      const out = await ingestPayload(p, 'weekA', { store });
      if (out.status !== 'queued') continue;
      await jobs.run(out.jobId);
      const state = jobs.jobs.find((j) => j.id === out.jobId)?.state as { creates: unknown[] };
      if (state.creates.length > 0) { lastWithCreate = out.jobId; break; }
    }
    expect(lastWithCreate).not.toBeNull();
    const before = jira.kitState.issues.size;
    await jobs.run(lastWithCreate as string, { fromStep: 1 });
    expect(jira.kitState.issues.size).toBe(before);
    const state = jobs.jobs.find((j) => j.id === lastWithCreate)?.state as { outcomes: Record<string, string> };
    expect(Object.values(state.outcomes)).toEqual(['skipped']);
  });

  it('a build posted twice is processed once', async () => {
    const { store, jobs } = setup();
    expect((await ingestPayload(WEEK_A[0], 'weekA', { store })).status).toBe('queued');
    expect((await ingestPayload(WEEK_A[0], 'weekA', { store })).status).toBe('duplicate');
    expect(jobs.jobs).toHaveLength(1);
  });

  it('heals a lost enqueue: the repeat post queues the job the first post failed to queue', async () => {
    const { store, jobs } = setup();
    const enqueue = jobs.runtime.enqueue as NonNullable<typeof jobs.runtime.enqueue>;
    setKitRuntime({ ...jobs.runtime, enqueue: async () => { throw new Error('queue down'); } });
    await expect(ingestPayload(livePayload(), 'live', { store })).rejects.toThrow('queue down');
    setKitRuntime({ ...jobs.runtime, enqueue });
    expect((await ingestPayload(livePayload(), 'live', { store })).status).toBe('duplicate');
    expect(jobs.jobs).toHaveLength(1);
  });

  it('runs inline for the seeder and eval, with the same result as the queue', async () => {
    const queued = setup();
    for (const p of WEEK_A) {
      const out = await ingestPayload(p, 'weekA', { store: queued.store });
      if (out.status === 'queued') await queued.jobs.run(out.jobId, { failAtStep: 1 }).catch(() => undefined);
    }
    const inline = memoryStore();
    for (const p of WEEK_A) await ingestPayload(p, 'weekA', { store: inline, inline: { ai: rulesOnlyCauseAi() } });
    const sig = async (s: typeof inline) => (await s.causes()).map((c) => [c.id, [...c.signatureHashes].sort()]).sort();
    expect(await sig(inline)).toEqual(await sig(queued.store));
    expect((await inline.runs({})).length).toBe(WEEK_A.length);
  });

  it('keeps one create per cause from the engine actions', () => {
    const c = { type: 'create', causeId: 'c1', summary: 's', description: 'd', throughEventAt: 't' } as const;
    expect(createsOf([c, { ...c, summary: 'later' }, { type: 'comment', causeId: 'c1', jiraKey: 'SHOP-1', runIds: [], throughEventAt: 't' }]))
      .toEqual([c]);
  });

  it('refreshVerdicts does nothing for no causes or unknown causes', async () => {
    const store = memoryStore();
    expect(await refreshVerdicts(store, [])).toEqual([]);
    expect(await refreshVerdicts(store, ['nope'])).toEqual([]);
    expect(await applyCreates(store, [], SHOP)).toEqual({});
  });
});

describe('sc.processRun on the SQL store', () => {
  it('replays the first 60 Week A builds through sqlStore with the same causes as memoryStore', async () => {
    const sql = sqlStore({ sql: sqliteClient() });
    const { jobs } = setup(SHOP, sql as unknown as ReturnType<typeof memoryStore>);
    const slice = WEEK_A.slice(0, 60);
    for (const p of slice) {
      const out = await ingestPayload(p, 'weekA', { store: sql });
      if (out.status === 'queued') await jobs.run(out.jobId);
    }
    const mem = memoryStore();
    for (const p of slice) await ingestPayload(p, 'weekA', { store: mem, inline: { ai: rulesOnlyCauseAi() } });
    const sig = async (s: { causes(): Promise<{ id: string; signatureHashes: string[] }[]> }) =>
      (await s.causes()).map((c) => [...c.signatureHashes].sort().join(',')).sort();
    expect(await sig(sql)).toEqual(await sig(mem));
  });
});

describe('retention', () => {
  it('removes live runs older than 30 days, keeps sample runs and causes', async () => {
    const client = sqliteClient();
    const now = Date.parse('2026-12-08T09:00:00.000Z');
    const store = sqlStore({ sql: client, now: () => now });
    setup(SHOP, store as unknown as ReturnType<typeof memoryStore>);
    const old = livePayload({ runId: '1', startedAt: '2026-11-01T09:00:00.000Z' });
    const fresh = livePayload({ runId: '2', startedAt: '2026-12-07T09:00:00.000Z' });
    await ingestPayload(old, 'live', { store, now: () => Date.parse('2026-11-01T09:00:00.000Z'), inline: { ai: rulesOnlyCauseAi() } });
    await ingestPayload(fresh, 'live', { store, now: () => now, inline: { ai: rulesOnlyCauseAi() } });
    await ingestPayload(WEEK_A[0], 'weekA', { store, inline: { ai: rulesOnlyCauseAi() } });
    const causesBefore = (await store.causes()).length;
    const out = await makeRetention(async () => store, { now: () => now })();
    expect(out.runsRemoved).toBe(1);
    const ids = (await store.runs({})).map((r) => r.id).sort();
    expect(ids).toEqual(['live:github:shop-web:2:build:1', expect.stringMatching(/^weekA:/)]);
    expect((await store.causes()).length).toBe(causesBefore);
  });

  it('never throws from the scheduled trigger', async () => {
    const out = await makeRetention(async () => { throw new Error('db down'); })();
    expect(out).toEqual({ runsRemoved: 0, countersRemoved: 0 });
    expect(console.error).toHaveBeenCalled();
  });
});
