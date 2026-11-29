import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IssueAction } from '../../src/contracts';
import { setKitRuntime } from '../../src/kitAdapter';
import { toAdf } from '../../src/jira/adf';
import { issueUrl, jiraBaseUrl, jiraIssueKeyOf, setJiraRuntime } from '../../src/jira/baseUrl';
import { applyCreate, issueExternalKey } from '../../src/jira/issues';
import { makeFakeKit, makeFakeStore, mkCause } from './fakeStore';

type Create = Extract<IssueAction, { type: 'create' }>;

const ctx = { projectKey: 'SHOP', issueType: 'Bug' };
const action: Create = {
  type: 'create', causeId: 'c1', summary: 'Cannot find module left-pad (commit abc1234)',
  description: 'Broke on main.\n\n- run 1: https://ci.example/run/1\n\n```\nError: x\n```',
  throughEventAt: '2026-01-05T10:40:00.000Z',
};

let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setKitRuntime(null);
  setJiraRuntime(null);
  vi.restoreAllMocks();
});

describe('applyCreate', () => {
  it('creates the issue with exact fields and stores the key as created', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });

    expect(await applyCreate(store, action, ctx)).toBe('created');

    expect(fake.kitState.issues.get('sc-cause-c1')?.fields).toEqual({
      projectKey: 'SHOP',
      issueType: 'Bug',
      summary: 'Cannot find module left-pad (commit abc1234)',
      labels: ['same-cause', 'sc-cause-c1'],
      extra: { description: toAdf(action.description) },
    });
    expect((await store.causes())[0].jiraKey).toBe('SHOP-1');
    expect(store.states.get('c1')).toBe('created');
  });

  it('logs the described failures as the comment baseline, once, even for two concurrent creates', async () => {
    setKitRuntime(makeFakeKit().runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });

    await Promise.all([applyCreate(store, action, ctx), applyCreate(store, action, ctx)]);

    expect(store.commentLog).toEqual([{ causeId: 'c1', throughEventAt: '2026-01-05T10:40:00.000Z', runCount: 0 }]);
    expect((await store.causes())[0].lastCommentEventAt).toBe('2026-01-05T10:40:00.000Z');
  });

  it('logs no baseline when the create fails', async () => {
    const fake = makeFakeKit();
    fake.kitState.failIssue = true;
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });

    await applyCreate(store, action, ctx);

    expect(store.commentLog).toEqual([]);
  });

  it('keeps the created issue when only the baseline write fails', async () => {
    setKitRuntime(makeFakeKit().runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });
    vi.spyOn(store, 'logComment').mockRejectedValueOnce(new Error('store crashed'));

    expect(await applyCreate(store, action, ctx)).toBe('created');
    expect(store.states.get('c1')).toBe('created');
  });

  it('two concurrent creates for one cause make exactly one ensureIssue call', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });

    const results = await Promise.all([applyCreate(store, action, ctx), applyCreate(store, action, ctx)]);

    expect(fake.kitState.issueCalls).toBe(1);
    expect(fake.kitState.issues.size).toBe(1);
    expect([...results].sort()).toEqual(['created', 'skipped']);
  });

  it('does nothing when the claim is lost, even before any kit lookup', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });
    await store.claimJiraCreate('c1'); // another worker is creating

    expect(await applyCreate(store, action, ctx)).toBe('skipped');
    expect(fake.kitState.issueCalls).toBe(0);
  });

  it('does not create again once the cause has an issue', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause({ jiraKey: 'SHOP-9' })] });

    expect(await applyCreate(store, action, ctx)).toBe('skipped');
    expect(fake.kitState.issueCalls).toBe(0);
  });

  it('skips and logs for an unknown cause, without claiming or calling Jira', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore();

    expect(await applyCreate(store, action, ctx)).toBe('skipped');
    expect(fake.kitState.issueCalls).toBe(0);
    expect(errors).toHaveBeenCalledTimes(1);
  });

  it('adds the sample tag label and seed scope for a simulated cause', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause({ simulated: true })] });

    await applyCreate(store, action, ctx);

    expect(fake.kitState.issues.get('sc-cause-c1')?.fields.labels).toEqual(['same-cause', 'sc-cause-c1', 'same-cause-sample']);
    expect(fake.kitState.seedTags).toEqual(['same-cause-sample']);
  });

  it('adds the sample tag when the seed job says so, even for a non-simulated cause', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });

    await applyCreate(store, action, { ...ctx, seeded: true });

    expect(fake.kitState.issues.get('sc-cause-c1')?.fields.labels).toContain('same-cause-sample');
  });

  it('uses no seed scope and no sample label for a real cause', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });

    await applyCreate(store, action, { ...ctx, issueType: 'Task' });

    expect(fake.kitState.seedTags).toEqual([]);
    expect(fake.kitState.issues.get('sc-cause-c1')?.fields.issueType).toBe('Task');
  });

  it('marks the cause failed, logs, and never throws when Jira fails', async () => {
    const fake = makeFakeKit();
    fake.kitState.failIssue = true;
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });

    await expect(applyCreate(store, action, ctx)).resolves.toBe('failed');

    expect(store.states.get('c1')).toBe('failed');
    expect((await store.causes())[0].jiraKey).toBeNull();
    expect(errors).toHaveBeenCalled();
  });

  it('retries after a failure: the next run claims again and creates', async () => {
    const fake = makeFakeKit();
    fake.kitState.failIssue = true;
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });
    await applyCreate(store, action, ctx);

    fake.kitState.failIssue = false;
    expect(await applyCreate(store, action, ctx)).toBe('created');
    expect(fake.kitState.issues.size).toBe(1);
  });

  it('a retry after a crash between the Jira create and setJiraKey adopts the issue: one issue in total', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({ causes: [mkCause()] });
    store.failNextSetJiraKey(); // the issue exists in Jira, but the store write "crashes"

    expect(await applyCreate(store, action, ctx)).toBe('failed');
    expect(fake.kitState.issues.size).toBe(1);
    expect((await store.causes())[0].jiraKey).toBeNull();

    expect(await applyCreate(store, action, ctx)).toBe('created');
    expect(fake.kitState.issueCalls).toBe(2); // the retry asked again, with the same key
    expect(fake.kitState.issues.size).toBe(1); // and adopted instead of creating a second issue
    expect((await store.causes())[0].jiraKey).toBe('SHOP-1');
  });

  it('turns a numeric issue id from the kit into the issue key', async () => {
    const fake = makeFakeKit();
    fake.kitState.numericIds = true;
    setKitRuntime(fake.runtime);
    setJiraRuntime({ issueKeyOf: async (id) => `SHOP-${Number(id) - 1000}` });
    const store = makeFakeStore().add({ causes: [mkCause()] });

    expect(await applyCreate(store, action, ctx)).toBe('created');
    expect((await store.causes())[0].jiraKey).toBe('SHOP-1');
  });

  it('marks failed when the key lookup fails, and the retry adopts the same issue', async () => {
    const fake = makeFakeKit();
    fake.kitState.numericIds = true;
    setKitRuntime(fake.runtime);
    setJiraRuntime({ issueKeyOf: async () => { throw new Error('lookup failed'); } });
    const store = makeFakeStore().add({ causes: [mkCause()] });

    expect(await applyCreate(store, action, ctx)).toBe('failed');
    setJiraRuntime({ issueKeyOf: async () => 'SHOP-1' });
    expect(await applyCreate(store, action, ctx)).toBe('created');
    expect(fake.kitState.issues.size).toBe(1);
  });

  it('derives the external key from the cause id with the brand prefix', () => {
    expect(issueExternalKey('abc')).toBe('sc-cause-abc');
  });
});

describe('baseUrl', () => {
  it('builds a browse link and trims a trailing slash on the base', () => {
    expect(issueUrl('https://x.atlassian.net/', 'SHOP-12')).toBe('https://x.atlassian.net/browse/SHOP-12');
  });

  it('goes through the injectable resolver, never the network, in tests', async () => {
    setJiraRuntime({ baseUrl: async () => 'https://x.atlassian.net' });
    expect(await jiraBaseUrl()).toBe('https://x.atlassian.net');
    setJiraRuntime({ issueKeyOf: async (id) => `K-${id}` });
    expect(await jiraIssueKeyOf('7')).toBe('K-7');
  });
});
