import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND } from '../../src/brand';
import type { IssueAction } from '../../src/contracts';
import { setKitRuntime } from '../../src/kitAdapter';
import { applyComment, commentExternalKey, runsOfCause } from '../../src/jira/comments';
import { makeFakeKit, makeFakeStore, mkCause, mkFailure, mkRun } from './fakeStore';

type Comment = Extract<IssueAction, { type: 'comment' }>;

const T = (hhmm: string) => `2026-01-05T${hhmm}:00.000Z`;

function setup(over: Parameters<typeof mkCause>[0] = {}) {
  const fake = makeFakeKit();
  fake.kitState.issues.set('sc-cause-c1', { id: '1001', key: 'SHOP-1', fields: { projectKey: 'SHOP', issueType: 'Bug', summary: 's' } });
  setKitRuntime(fake.runtime);
  const cause = mkCause({ jiraKey: 'SHOP-1', ...over });
  const runs = [mkRun('4430', T('10:30')), mkRun('4431', T('10:45'), { repo: 'shop-web', branch: 'SHOP-150-x' })];
  const store = makeFakeStore().add({ causes: [cause], runs, failures: [mkFailure('4430'), mkFailure('4431')] });
  const action: Comment = {
    type: 'comment', causeId: 'c1', jiraKey: 'SHOP-1', runIds: ['run-4430', 'run-4431'], throughEventAt: T('10:45'),
  };
  return { fake, store, cause, runs, action };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setKitRuntime(null);
  vi.restoreAllMocks();
});

describe('applyComment', () => {
  it('posts the batched text from commentTextFor under an idempotent key, then logs it', async () => {
    const { fake, store, cause, runs, action } = setup();

    expect(await applyComment(store, action, { cause, runs })).toBe('posted');

    const key = 'sc-cause-c1:comment:2026-01-05T10:45:00.000Z';
    expect(commentExternalKey('c1', T('10:45'))).toBe(key);
    expect(fake.kitState.comments.get(key)).toEqual({
      id: 'c1',
      parent: 'sc-cause-c1',
      body: '2 more failures from this cause since Jan 5, 10:30 UTC: run 4430 (shop-api, main), run 4431 (shop-web, SHOP-150-x)',
    });
    expect(store.commentLog).toEqual([{ causeId: 'c1', throughEventAt: T('10:45'), runCount: 2 }]);
  });

  // Live 2026-12-04: the scheduled flush passes no seeded flag, and a sample cause's issue lives under the seed tag.
  it('comments inside the seed tag for a cause with sample-week runs, even when the caller passes no seeded flag', async () => {
    const { fake, store, cause, action } = setup();
    fake.kitState.issues.get('sc-cause-c1')!.tag = BRAND.seedTag;
    const runs = [mkRun('4430', T('10:30'), { source: 'weekA' }), mkRun('4431', T('10:45'))];

    expect(await applyComment(store, action, { cause, runs })).toBe('posted');
    expect(fake.kitState.seedTags).toEqual([BRAND.seedTag]);
  });

  it('comments outside the seed tag for a cause with only live runs', async () => {
    const { fake, store, cause, runs, action } = setup();
    expect(await applyComment(store, action, { cause, runs })).toBe('posted');
    expect(fake.kitState.seedTags).toEqual([]);
  });

  it('the same action twice (even with a stale cause copy) makes one comment and one log row', async () => {
    const { fake, store, cause, runs, action } = setup();

    await applyComment(store, action, { cause, runs });
    expect(await applyComment(store, action, { cause, runs })).toBe('skipped');

    expect(fake.kitState.commentCalls).toBe(1);
    expect(fake.kitState.comments.size).toBe(1);
    expect(store.commentLog).toHaveLength(1);
  });

  it('a retry after a crash before logComment adopts the same comment', async () => {
    const { fake, store, cause, runs, action } = setup();
    vi.spyOn(store, 'logComment').mockRejectedValueOnce(new Error('store crashed'));

    expect(await applyComment(store, action, { cause, runs })).toBe('failed');
    expect(await applyComment(store, action, { cause, runs })).toBe('posted');

    expect(fake.kitState.commentCalls).toBe(2);
    expect(fake.kitState.comments.size).toBe(1);
    expect(store.commentLog).toHaveLength(1);
  });

  it('does not log and never throws when Jira fails', async () => {
    const { fake, store, cause, runs, action } = setup();
    fake.kitState.failComment = true;

    await expect(applyComment(store, action, { cause, runs })).resolves.toBe('failed');

    expect(store.commentLog).toEqual([]);
    expect(console.error).toHaveBeenCalled();
  });

  it('posts a later window after an earlier one', async () => {
    const { fake, store, cause, runs, action } = setup();
    await applyComment(store, action, { cause, runs });
    const later = [...runs, mkRun('4440', T('11:20'))];
    store.add({ runs: [later[2]], failures: [mkFailure('4440')] });

    const second: Comment = { ...action, runIds: ['run-4440'], throughEventAt: T('11:20') };
    expect(await applyComment(store, second, { cause, runs: later })).toBe('posted');

    expect(fake.kitState.comments.size).toBe(2);
    expect(store.commentLog.map((l) => l.runCount)).toEqual([2, 1]);
  });

  it('posts the fix line for a fixed regression', async () => {
    const fix = mkRun('4500', T('12:00'), { status: 'passed', sha: 'deadbee1234' });
    const { fake, store, cause } = setup({ fixedSha: 'deadbee1234' });
    store.add({ runs: [fix] });
    const action: Comment = {
      type: 'comment', causeId: 'c1', jiraKey: 'SHOP-1', runIds: ['run-4500'], throughEventAt: T('12:00'),
    };

    expect(await applyComment(store, action, { cause, runs: [fix] })).toBe('posted');

    expect([...fake.kitState.comments.values()][0].body).toBe('Passed on main at commit deadbee.');
  });

  it('skips an empty comment instead of posting a blank one', async () => {
    const { fake, store, cause, runs, action } = setup();

    expect(await applyComment(store, { ...action, runIds: ['no-such-run'] }, { cause, runs })).toBe('skipped');
    expect(fake.kitState.commentCalls).toBe(0);
  });

  it('posts under the seed scope for a simulated cause', async () => {
    const { fake, store, cause, runs, action } = setup({ simulated: true });

    await applyComment(store, action, { cause, runs });

    expect(fake.kitState.seedTags).toEqual(['why-red-sample']);
  });
});

describe('runsOfCause', () => {
  it('returns the failing runs and the passing runs of the same repos, without duplicates', async () => {
    const { store, cause } = setup();
    store.add({ runs: [mkRun('4600', T('13:00'), { status: 'passed' }), mkRun('9', T('13:00'), { repo: 'other' })] });

    const ids = (await runsOfCause(store, cause)).map((r) => r.id).sort();

    expect(ids).toEqual(['run-4430', 'run-4431', 'run-4600']);
  });
});
