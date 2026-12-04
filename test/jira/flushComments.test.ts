import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setKitRuntime } from '../../src/kitAdapter';
import { COMMENTS_DUE_KEY, flushDueComments, makeFlushComments, markCommentsDue } from '../../src/jobs/flushComments';
import { applyCreate } from '../../src/jira/issues';
import { makeFakeKit, makeFakeStore, mkCause, mkFailure, mkRun } from './fakeStore';

const T = (hhmm: string) => `2026-01-05T${hhmm}:00.000Z`;

function setup(over: Parameters<typeof mkCause>[0] = {}) {
  const fake = makeFakeKit();
  fake.kitState.issues.set('sc-cause-c1', { id: '1001', key: 'SHOP-1', fields: { projectKey: 'SHOP', issueType: 'Bug', summary: 's' } });
  setKitRuntime(fake.runtime);
  const store = makeFakeStore().add({
    causes: [mkCause({ jiraKey: 'SHOP-1', ...over })],
    runs: [mkRun('4430', T('10:30')), mkRun('4431', T('10:40'))],
    failures: [mkFailure('4430'), mkFailure('4431')],
  });
  return { fake, store };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setKitRuntime(null);
  vi.restoreAllMocks();
});

describe('flushDueComments', () => {
  it('posts the first batched comment for a cause that has an issue and new failures', async () => {
    const { fake, store } = setup();

    expect(await flushDueComments(store, T('10:50'))).toEqual({ posted: 1, skipped: 0 });

    expect([...fake.kitState.comments.values()].map((c) => c.body)).toEqual([
      '2 more failures from this cause since Jan 5, 10:30 UTC: run 4430 (shop-api, main), run 4431 (shop-api, main)',
    ]);
    expect(store.commentLog).toEqual([{ causeId: 'c1', throughEventAt: T('10:40'), runCount: 2 }]);
  });

  it('is idempotent: a second flush posts nothing', async () => {
    const { fake, store } = setup();
    await flushDueComments(store, T('10:50'));

    expect(await flushDueComments(store, T('10:55'))).toEqual({ posted: 0, skipped: 1 });
    expect(fake.kitState.comments.size).toBe(1);
  });

  it('waits until 30 minutes of event time have passed since the last comment', async () => {
    const { fake, store } = setup({ lastCommentEventAt: T('10:40') });
    store.add({ runs: [mkRun('4440', T('10:45'))], failures: [mkFailure('4440')] });

    // 11:05 is 25 minutes after the last comment: not yet.
    expect(await flushDueComments(store, T('11:05'))).toEqual({ posted: 0, skipped: 1 });
    // 11:10 is exactly 30 minutes after: due. The window is a minimum gap, so 30 is enough.
    expect(await flushDueComments(store, T('11:10'))).toEqual({ posted: 1, skipped: 0 });
    expect([...fake.kitState.comments.values()][0].body).toBe(
      '1 more failure from this cause since Jan 5, 10:45 UTC: run 4440 (shop-api, main)',
    );
  });

  it('batches failures that arrive inside the window into one comment when the window passes', async () => {
    const { fake, store } = setup({ lastCommentEventAt: T('10:00') });
    // Failures at 10:30 and 10:40 (from setup), flush at 10:45: 45 minutes since the last comment.

    expect(await flushDueComments(store, T('10:45'))).toEqual({ posted: 1, skipped: 0 });
    expect(fake.kitState.comments.size).toBe(1);
    expect(store.commentLog[0].runCount).toBe(2);
  });

  it('leaves out runs that happen after "now" (event time, not insert order)', async () => {
    const { store } = setup();

    await flushDueComments(store, T('10:35'));

    expect(store.commentLog).toEqual([{ causeId: 'c1', throughEventAt: T('10:30'), runCount: 1 }]);
  });

  it('skips a cause with no new failures since its last comment', async () => {
    const { fake, store } = setup({ lastCommentEventAt: T('10:40') });

    expect(await flushDueComments(store, T('12:00'))).toEqual({ posted: 0, skipped: 1 });
    expect(fake.kitState.commentCalls).toBe(0);
  });

  it('ignores causes that have no Jira issue yet', async () => {
    const { fake, store } = setup({ jiraKey: null });

    expect(await flushDueComments(store, T('12:00'))).toEqual({ posted: 0, skipped: 0 });
    expect(fake.kitState.commentCalls).toBe(0);
  });

  it('counts a Jira failure as skipped and retries on the next flush', async () => {
    const { fake, store } = setup();
    fake.kitState.failComment = true;
    expect(await flushDueComments(store, T('10:50'))).toEqual({ posted: 0, skipped: 1 });

    fake.kitState.failComment = false;
    expect(await flushDueComments(store, T('11:00'))).toEqual({ posted: 1, skipped: 0 });
  });

  it('includes the passing main run that fixed a regression', async () => {
    const { fake, store } = setup({ fixedSha: 'deadbee1234', lastCommentEventAt: T('10:40') });
    store.add({ runs: [mkRun('4500', T('12:00'), { status: 'passed', sha: 'deadbee1234' })] });

    expect(await flushDueComments(store, T('12:05'))).toEqual({ posted: 1, skipped: 0 });
    expect([...fake.kitState.comments.values()][0].body).toBe('Passed on main at commit deadbee.');
  });

  it('flushes several causes in one pass', async () => {
    const { fake, store } = setup();
    store.add({
      causes: [mkCause({ id: 'c2', jiraKey: 'SHOP-2', signatureHashes: ['sig2'] })],
      runs: [mkRun('5000', T('10:20'), { repo: 'shop-web' })],
      failures: [mkFailure('5000', { signatureHash: 'sig2' })],
    });
    fake.kitState.issues.set('sc-cause-c2', { id: '1002', key: 'SHOP-2', fields: { projectKey: 'SHOP', issueType: 'Bug', summary: 's' } });

    expect(await flushDueComments(store, T('10:50'))).toEqual({ posted: 2, skipped: 0 });
  });
});

describe('create, then flush', () => {
  it('the first comment lists only failures newer than the ones the description covers', async () => {
    const fake = makeFakeKit();
    setKitRuntime(fake.runtime);
    const store = makeFakeStore().add({
      causes: [mkCause()],
      runs: [mkRun('4430', T('10:30')), mkRun('4431', T('10:40'))],
      failures: [mkFailure('4430'), mkFailure('4431')],
    });
    await applyCreate(store, {
      type: 'create', causeId: 'c1', summary: 's', description: 'd', throughEventAt: T('10:40'),
    }, { projectKey: 'SHOP', issueType: 'Bug' });

    // Right after the create there is nothing new to say.
    expect(await flushDueComments(store, T('10:50'))).toEqual({ posted: 0, skipped: 1 });
    expect(fake.kitState.comments.size).toBe(0);

    store.add({ runs: [mkRun('4440', T('11:20'))], failures: [mkFailure('4440')] });
    expect(await flushDueComments(store, T('11:20'))).toEqual({ posted: 1, skipped: 0 });
    expect([...fake.kitState.comments.values()].map((c) => c.body)).toEqual([
      '1 more failure from this cause since Jan 5, 11:20 UTC: run 4440 (shop-api, main)',
    ]);
  });
});

describe('makeFlushComments', () => {
  it('returns a handler that reads the store lazily and uses the injected clock', async () => {
    const { store } = setup();
    const getStore = vi.fn(async () => store);
    const handler = makeFlushComments(getStore, { now: () => T('10:50') });
    expect(getStore).not.toHaveBeenCalled();

    expect(await handler()).toEqual({ posted: 1, skipped: 0 });
    expect(getStore).toHaveBeenCalledTimes(1);
  });

  describe('with the comments-due mark (Forge SQL is metered)', () => {
    function memKv(init: Record<string, unknown> = {}) {
      const m = new Map<string, unknown>(Object.entries(init));
      return {
        m,
        get: vi.fn(async (k: string) => m.get(k)),
        set: vi.fn(async (k: string, v: unknown) => { m.set(k, v); }),
        delete: vi.fn(async (k: string) => { m.delete(k); }),
      };
    }

    it('opens no store at all when no job marked comments due', async () => {
      const kv = memKv();
      const getStore = vi.fn(async () => setup().store);
      expect(await makeFlushComments(getStore, { kv, now: () => T('10:50') })()).toEqual({ posted: 0, skipped: 0 });
      expect(getStore).not.toHaveBeenCalled();
    });

    it('posts, then clears the mark once nothing is waiting', async () => {
      const kv = memKv();
      await markCommentsDue(kv, T('10:45'));
      const { store } = setup();
      const handler = makeFlushComments(async () => store, { kv, now: () => T('10:50') });
      expect(await handler()).toEqual({ posted: 1, skipped: 0 });
      expect(kv.m.has(COMMENTS_DUE_KEY)).toBe(false);
    });

    it('keeps the mark while a comment waits for its window', async () => {
      const kv = memKv();
      await markCommentsDue(kv, T('10:45'));
      const { store } = setup({ lastCommentEventAt: T('10:40') });
      store.add({ runs: [mkRun('4440', T('10:45'))], failures: [mkFailure('4440')] });
      expect(await makeFlushComments(async () => store, { kv, now: () => T('11:05') })()).toEqual({ posted: 0, skipped: 1 });
      expect(kv.m.get(COMMENTS_DUE_KEY)).toBe(T('10:45'));
    });

    it('keeps a newer mark that a job set during the pass', async () => {
      const kv = memKv();
      await markCommentsDue(kv, T('10:45'));
      const { store } = setup();
      const getStore = async () => { await markCommentsDue(kv, T('10:49')); return store; };
      await makeFlushComments(getStore, { kv, now: () => T('10:50') })();
      expect(kv.m.get(COMMENTS_DUE_KEY)).toBe(T('10:49'));
    });
  });

  it('does not throw when the store cannot be opened', async () => {
    const handler = makeFlushComments(async () => { throw new Error('sql down'); });

    await expect(handler()).resolves.toEqual({ posted: 0, skipped: 0 });
    expect(console.error).toHaveBeenCalled();
  });
});
