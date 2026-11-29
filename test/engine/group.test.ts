import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { CauseAI, CauseSummary, FailureRecord, PatternClass, RunRecord } from '../../src/contracts';
import { AI_EXCERPT_MAX_CHARS, AI_MAX_EXCERPTS } from '../../src/ai/prompts';
import { groupSignatures, signatureStats } from '../../src/engine/group';
import { jaccard, tokenJaccard, tokens } from '../../src/engine/similarity';

function run(id: string, startedAt: string): RunRecord {
  return {
    id, idemKey: `idem-${id}`, workItemKey: null, source: 'weekA', receivedAt: startedAt,
    ci: 'github', repo: 'acme/web', branch: 'main', defaultBranch: 'main', sha: 'a'.repeat(40),
    job: 'test', attempt: 1, runId: `ci-${id}`, runUrl: `https://ci.example/${id}`, status: 'failed', startedAt,
  };
}

let nextId = 0;
function fail(runId: string, signatureHash: string, errorLine: string, patternClass: PatternClass = 'exception',
  excerpt = `excerpt ${signatureHash} ${runId}`): FailureRecord {
  nextId += 1;
  return {
    id: `f${String(nextId).padStart(4, '0')}`, runId, signatureHash, errorLine, patternClass,
    testName: null, frames: [`at ${signatureHash}`], excerpt,
  };
}

const day = (d: number): string => `2026-11-${String(d).padStart(2, '0')}T10:00:00.000Z`;
const runs = (count: number): RunRecord[] => Array.from({ length: count }, (_, i) => run(`r${i + 1}`, day(i + 1)));

type Answer = { same: boolean; reason: string; source: 'ai' | 'rules' };
function fakeAi(decide: (a: CauseSummary, b: CauseSummary) => Answer | Error): CauseAI & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    calls,
    sameCause(a, b) {
      calls.push([a.errorLine, b.errorLine]);
      const out = decide(a, b);
      return out instanceof Error ? Promise.reject(out) : Promise.resolve(out);
    },
    nameCause() {
      return Promise.reject(new Error('not used by grouping'));
    },
  };
}

// Token Jaccard 5/7 = 0.71: between BORDERLINE_LOW and MERGE_IN_CODE.
const DB = 'connection refused to db host <ip>';
const CACHE = 'connection refused to cache host <ip>';
const QUEUE = 'connection refused to queue host <ip>';
// Shares 10 of 11 tokens with LONG_B: 0.909, at or above MERGE_IN_CODE.
const LONG_A = 'error alpha beta gamma delta epsilon zeta eta theta iota';
const LONG_B = 'error alpha beta gamma delta epsilon zeta eta theta iota kappa';
const LOCK = 'timeout waiting for lock';
const MODULE = 'cannot find module left pad';

describe('similarity', () => {
  it('lowercases and splits on non-alphanumerics', () => {
    expect([...tokens('Error: ECONNREFUSED at db.host:5432')]).toEqual(['error', 'econnrefused', 'at', 'db', 'host', '5432']);
  });

  it('keeps a placeholder as one token, distinct from the plain word', () => {
    expect([...tokens('bind port <port> failed')]).toEqual(['bind', 'port', '<port>', 'failed']);
  });

  it('gives no tokens for an empty or punctuation-only line', () => {
    expect(tokens('').size).toBe(0);
    expect(tokens(' -- !! ').size).toBe(0);
  });

  it('computes Jaccard as shared over union', () => {
    expect(jaccard(new Set([1, 2]), new Set([2, 3]))).toBeCloseTo(1 / 3, 10);
    expect(jaccard(new Set(['a']), new Set(['a']))).toBe(1);
    expect(jaccard(new Set(['a']), new Set<string>())).toBe(0);
  });

  it('gives 0 for two empty sets', () => {
    expect(jaccard(new Set(), new Set())).toBe(0);
  });

  it('compares error lines by tokens, ignoring case and punctuation', () => {
    expect(tokenJaccard('Lock TIMEOUT!', 'lock, timeout')).toBe(1);
    expect(tokenJaccard(DB, CACHE)).toBeCloseTo(5 / 7, 10);
    expect(tokenJaccard(LONG_A, LONG_B)).toBeCloseTo(10 / 11, 10);
  });
});

describe('signatureStats', () => {
  it('returns nothing for no failures', () => {
    expect(signatureStats([], runs(3))).toEqual([]);
  });

  it('sorts by hash, with sorted unique run ids and the earliest start time', () => {
    const rs = runs(3);
    const stats = signatureStats([
      fail('r3', 'bbbb', LOCK), fail('r2', 'aaaa', DB), fail('r3', 'aaaa', DB), fail('r2', 'aaaa', DB),
    ], rs);
    expect(stats.map((s) => s.signatureHash)).toEqual(['aaaa', 'bbbb']);
    expect(stats[0].failingRunIds).toEqual(['r2', 'r3']);
    expect(stats[0].firstSeenAt).toBe(day(2));
    expect(stats[1].failingRunIds).toEqual(['r3']);
    expect(stats[1].firstSeenAt).toBe(day(3));
  });

  it('takes the error line, frames and class from the earliest failure', () => {
    const late = fail('r3', 'aaaa', 'late line', 'timeout');
    const early = fail('r1', 'aaaa', 'early line', 'network');
    const [s] = signatureStats([late, early], runs(3));
    expect(s.errorLine).toBe('early line');
    expect(s.patternClass).toBe('network');
    expect(s.frames).toEqual(early.frames);
  });

  it('keeps excerpts from the earliest failures only, each cut to the AI limit', () => {
    const long = 'x'.repeat(AI_EXCERPT_MAX_CHARS + 50);
    const stats = signatureStats([
      fail('r3', 'aaaa', DB, 'network', 'third'), fail('r1', 'aaaa', DB, 'network', long),
      fail('r2', 'aaaa', DB, 'network', 'second'),
    ], runs(3));
    expect(AI_MAX_EXCERPTS).toBe(2);
    expect(stats[0].excerpts).toEqual(['x'.repeat(AI_EXCERPT_MAX_CHARS), 'second']);
  });

  it('leaves out failures whose run is unknown', () => {
    const stats = signatureStats([fail('r1', 'aaaa', DB), fail('ghost', 'aaaa', DB), fail('ghost', 'bbbb', LOCK)], runs(1));
    expect(stats).toHaveLength(1);
    expect(stats[0].failingRunIds).toEqual(['r1']);
  });
});

describe('groupSignatures: exact', () => {
  it('returns no groups for no failures', async () => {
    expect(await groupSignatures([], [], null)).toEqual([]);
  });

  it('makes one group per signature, however many times it failed', async () => {
    const groups = await groupSignatures([fail('r1', 'aaaa', DB), fail('r2', 'aaaa', DB), fail('r2', 'aaaa', DB)],
      runs(2), null);
    expect(groups).toEqual([{
      representative: 'aaaa', signatureHashes: ['aaaa'],
      joins: [{ signatureHash: 'aaaa', joinedBy: 'exact', reason: 'First error seen for this cause' }],
    }]);
  });
});

describe('groupSignatures: fail-together', () => {
  it('merges signatures that fail in the same runs', async () => {
    const fs = ['r1', 'r2', 'r3'].flatMap((r) => [fail(r, 'aaaa', LOCK), fail(r, 'bbbb', MODULE)]);
    const groups = await groupSignatures(fs, runs(3), null);
    expect(groups).toHaveLength(1);
    expect(groups[0].signatureHashes).toEqual(['aaaa', 'bbbb']);
    expect(groups[0].joins[1]).toEqual({
      signatureHash: 'bbbb', joinedBy: 'fail_together', reason: 'Failed in the same runs (3 of 3 runs together)',
    });
  });

  it('counts runs together out of all runs either failed in', async () => {
    const fs = [
      ...['r1', 'r2', 'r3', 'r4'].map((r) => fail(r, 'aaaa', LOCK)),
      ...['r1', 'r2', 'r3'].map((r) => fail(r, 'bbbb', MODULE)),
    ];
    const [g] = await groupSignatures(fs, runs(4), null);
    expect(g.joins[1].reason).toBe('Failed in the same runs (3 of 4 runs together)');
  });

  it('keeps signatures apart below the overlap threshold', async () => {
    // 3 shared of 6 total = 0.5 < 0.6
    const fs = [
      ...['r1', 'r2', 'r3', 'r4', 'r5'].map((r) => fail(r, 'aaaa', LOCK)),
      ...['r1', 'r2', 'r3', 'r6'].map((r) => fail(r, 'bbbb', MODULE)),
    ];
    expect(await groupSignatures(fs, runs(6), null)).toHaveLength(2);
  });

  it('never merges incompatible classes by fail-together', async () => {
    const fs = ['r1', 'r2', 'r3', 'r4'].flatMap((r) => [fail(r, 'aaaa', LOCK, 'lock'), fail(r, 'bbbb', MODULE, 'dependency')]);
    const groups = await groupSignatures(fs, runs(4), null);
    expect(groups.map((g) => g.signatureHashes)).toEqual([['aaaa'], ['bbbb']]);
  });

  it('treats other as compatible with any class', async () => {
    const fs = ['r1', 'r2', 'r3'].flatMap((r) => [fail(r, 'aaaa', LOCK, 'lock'), fail(r, 'bbbb', MODULE, 'other')]);
    const groups = await groupSignatures(fs, runs(3), null);
    expect(groups).toHaveLength(1);
    expect(groups[0].joins[1].joinedBy).toBe('fail_together');
  });

  it('never merges with fewer than 3 failing runs, even at overlap 1.0', async () => {
    const fs = ['r1', 'r2'].flatMap((r) => [fail(r, 'aaaa', LOCK), fail(r, 'bbbb', MODULE)]);
    const ai = fakeAi(() => ({ same: true, reason: 'x', source: 'ai' }));
    const groups = await groupSignatures(fs, runs(2), ai);
    expect(groups).toHaveLength(2);
    expect(ai.calls).toEqual([]); // the lines share no words, so AI is never asked either
  });
});

describe('groupSignatures: borderline text and AI', () => {
  const pair = (a: string, b: string): FailureRecord[] => [fail('r1', 'aaaa', a), fail('r2', 'bbbb', b)];

  it('merges a high text match in code without asking AI', async () => {
    const ai = fakeAi(() => ({ same: false, reason: 'no', source: 'ai' }));
    const groups = await groupSignatures(pair(LONG_A, LONG_B), runs(2), ai);
    expect(ai.calls).toEqual([]);
    expect(groups).toHaveLength(1);
    expect(groups[0].joins[1]).toEqual({
      signatureHash: 'bbbb', joinedBy: 'exact', reason: 'Same error after cleanup (91% of words match)',
    });
  });

  it('keeps a low text match apart without asking AI', async () => {
    const ai = fakeAi(() => ({ same: true, reason: 'yes', source: 'ai' }));
    const groups = await groupSignatures(pair(LOCK, MODULE), runs(2), ai);
    expect(groups).toHaveLength(2);
    expect(ai.calls).toEqual([]);
  });

  it('records an AI-joined pair as joinedBy ai with the AI reason, asking with the smaller hash first', async () => {
    const ai = fakeAi(() => ({ same: true, reason: 'Both lose the database connection', source: 'ai' }));
    const groups = await groupSignatures([fail('r2', 'bbbb', CACHE), fail('r1', 'aaaa', DB)], runs(2), ai);
    expect(ai.calls).toEqual([[DB, CACHE]]);
    expect(groups).toHaveLength(1);
    expect(groups[0].joins).toEqual([
      { signatureHash: 'aaaa', joinedBy: 'exact', reason: 'First error seen for this cause' },
      { signatureHash: 'bbbb', joinedBy: 'ai', reason: 'Both lose the database connection' },
    ]);
  });

  it('asks with the smaller hash first even when the other was seen first', async () => {
    const ai = fakeAi(() => ({ same: true, reason: 'Same outage', source: 'ai' }));
    const [g] = await groupSignatures([fail('r1', 'bbbb', CACHE), fail('r2', 'aaaa', DB)], runs(2), ai);
    expect(ai.calls).toEqual([[DB, CACHE]]);
    expect(g.representative).toBe('bbbb');
    expect(g.joins[0]).toEqual({ signatureHash: 'aaaa', joinedBy: 'ai', reason: 'Same outage' });
  });

  it('passes the full summary to the AI', async () => {
    const seen: CauseSummary[] = [];
    const ai = fakeAi((a, b) => {
      seen.push(a, b);
      return { same: false, reason: 'no', source: 'ai' };
    });
    await groupSignatures(pair(DB, CACHE), runs(2), ai);
    expect(seen[0]).toEqual({ errorLine: DB, frames: ['at aaaa'], excerpts: ['excerpt aaaa r1'], patternClass: 'exception' });
  });

  it('keeps the pair apart when the AI says different', async () => {
    const ai = fakeAi(() => ({ same: false, reason: 'Different services', source: 'ai' }));
    expect(await groupSignatures(pair(DB, CACHE), runs(2), ai)).toHaveLength(2);
    expect(ai.calls).toHaveLength(1);
  });

  it('keeps the pair apart when the answer came from rules, not AI', async () => {
    const ai = fakeAi(() => ({ same: true, reason: 'fallback', source: 'rules' }));
    expect(await groupSignatures(pair(DB, CACHE), runs(2), ai)).toHaveLength(2);
  });

  it('rules-only mode leaves borderline pairs separate', async () => {
    const groups = await groupSignatures(pair(DB, CACHE), runs(2), null);
    expect(groups.map((g) => g.signatureHashes)).toEqual([['aaaa'], ['bbbb']]);
  });

  it('keeps pairs apart when the AI call rejects or throws', async () => {
    const rejecting = fakeAi(() => new Error('rate limited'));
    expect(await groupSignatures(pair(DB, CACHE), runs(2), rejecting)).toHaveLength(2);
    const throwing: CauseAI = {
      sameCause() { throw new Error('boom'); },
      nameCause() { return Promise.reject(new Error('unused')); },
    };
    expect(await groupSignatures(pair(DB, CACHE), runs(2), throwing)).toHaveLength(2);
  });

  it('asks each pair at most once', async () => {
    const ai = fakeAi(() => ({ same: false, reason: 'no', source: 'ai' }));
    const fs = [fail('r1', 'aaaa', DB), fail('r2', 'bbbb', CACHE), fail('r3', 'cccc', QUEUE), fail('r4', 'aaaa', DB)];
    await groupSignatures(fs, runs(4), ai);
    expect(ai.calls).toEqual([[DB, CACHE], [DB, QUEUE], [CACHE, QUEUE]]);
  });

  it('skips pairs that are already connected', async () => {
    const ai = fakeAi(() => ({ same: true, reason: 'Same outage', source: 'ai' }));
    const fs = [fail('r1', 'aaaa', DB), fail('r2', 'bbbb', CACHE), fail('r3', 'cccc', QUEUE)];
    const groups = await groupSignatures(fs, runs(3), ai);
    // a-b joins, then a-c joins, so b-c is never asked.
    expect(ai.calls).toEqual([[DB, CACHE], [DB, QUEUE]]);
    expect(groups).toHaveLength(1);
    expect(groups[0].joins.map((j) => j.joinedBy)).toEqual(['exact', 'ai', 'ai']);
  });

  it('prefers fail-together over text and text over AI for the same pair', async () => {
    const ai = fakeAi(() => ({ same: true, reason: 'yes', source: 'ai' }));
    const fs = ['r1', 'r2', 'r3'].flatMap((r) => [fail(r, 'aaaa', LONG_A), fail(r, 'bbbb', LONG_B)]);
    const [g] = await groupSignatures(fs, runs(3), ai);
    expect(g.joins[1].joinedBy).toBe('fail_together');
    expect(ai.calls).toEqual([]);
  });
});

describe('groupSignatures: representative and order', () => {
  it('picks the earliest-seen signature as representative, not the smallest hash', async () => {
    const fs = [fail('r1', 'zzzz', LONG_A), fail('r2', 'aaaa', LONG_B)];
    const [g] = await groupSignatures(fs, runs(2), null);
    expect(g.representative).toBe('zzzz');
    expect(g.signatureHashes).toEqual(['aaaa', 'zzzz']);
    expect(g.joins).toEqual([
      { signatureHash: 'aaaa', joinedBy: 'exact', reason: 'Same error after cleanup (91% of words match)' },
      { signatureHash: 'zzzz', joinedBy: 'exact', reason: 'First error seen for this cause' },
    ]);
  });

  it('breaks a first-seen tie by the smallest hash', async () => {
    const fs = [fail('r1', 'zzzz', LONG_A), fail('r1', 'mmmm', LONG_B)];
    const [g] = await groupSignatures(fs, runs(1), null);
    expect(g.representative).toBe('mmmm');
  });

  it('records each join as the edge that linked it into a chain', async () => {
    // a-b fail together; c matches b in text only; the representative is c, seen first.
    const fs = [
      fail('r0', 'cccc', LONG_A, 'lock'),
      ...['r1', 'r2', 'r3'].flatMap((r) => [fail(r, 'aaaa', MODULE, 'lock'), fail(r, 'bbbb', LONG_B, 'lock')]),
    ];
    const rs = [run('r0', day(1)), run('r1', day(2)), run('r2', day(3)), run('r3', day(4))];
    const [g] = await groupSignatures(fs, rs, null);
    expect(g.representative).toBe('cccc');
    expect(g.joins).toEqual([
      { signatureHash: 'aaaa', joinedBy: 'fail_together', reason: 'Failed in the same runs (3 of 3 runs together)' },
      { signatureHash: 'bbbb', joinedBy: 'exact', reason: 'Same error after cleanup (91% of words match)' },
      { signatureHash: 'cccc', joinedBy: 'exact', reason: 'First error seen for this cause' },
    ]);
  });

  it('sorts groups by representative', async () => {
    const fs = [fail('r1', 'zzzz', LOCK), fail('r2', 'aaaa', MODULE), fail('r3', 'mmmm', DB)];
    const groups = await groupSignatures(fs, runs(3), null);
    expect(groups.map((g) => g.representative)).toEqual(['aaaa', 'mmmm', 'zzzz']);
  });

  it('gives identical groups for shuffled failures and runs', async () => {
    const rs = runs(6);
    const fs = [
      ...['r1', 'r2', 'r3', 'r4'].flatMap((r) => [fail(r, 'aaaa', LOCK, 'lock'), fail(r, 'bbbb', MODULE, 'other')]),
      fail('r2', 'cccc', DB, 'network'), fail('r5', 'dddd', CACHE, 'network'), fail('r6', 'eeee', QUEUE, 'network'),
      fail('r6', 'ffff', LONG_A), fail('r5', 'gggg', LONG_B), fail('r1', 'gggg', LONG_B),
    ];
    const answer = (a: CauseSummary, b: CauseSummary): Answer =>
      ({ same: a.errorLine === DB || b.errorLine === DB, reason: 'Both lose a backend connection', source: 'ai' });
    const expected = await groupSignatures(fs, rs, fakeAi(answer));
    expect(expected.map((g) => g.signatureHashes)).toEqual([['aaaa', 'bbbb'], ['cccc', 'dddd', 'eeee'], ['ffff', 'gggg']]);
    await fc.assert(fc.asyncProperty(
      fc.shuffledSubarray(fs, { minLength: fs.length }),
      fc.shuffledSubarray(rs, { minLength: rs.length }),
      async (f2, r2) => {
        expect(await groupSignatures(f2, r2, fakeAi(answer))).toEqual(expected);
        expect(signatureStats(f2, r2)).toEqual(signatureStats(fs, rs));
      },
    ), { numRuns: 50 });
  });
});
