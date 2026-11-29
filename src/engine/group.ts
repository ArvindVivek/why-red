// Grouping signatures into causes (design 4.3): exact, then fail-together, then borderline text, then AI.
// Order-free: every list is sorted with explicit tie-breaks and edges are tried in a fixed order, so shuffling
// the input arrays never changes the groups or their reasons.
import type { CauseAI, CauseSummary, FailureRecord, PatternClass, RunRecord } from '../contracts';
import { AI_EXCERPT_MAX_CHARS, AI_MAX_EXCERPTS } from '../ai/prompts';
import { BORDERLINE_LOW, FAIL_TOGETHER_JACCARD, MERGE_IN_CODE, MIN_RUNS_FOR_FAIL_TOGETHER } from './constants';
import { jaccard, tokenJaccard } from './similarity';

export interface SignatureStats {
  signatureHash: string; errorLine: string; frames: string[]; patternClass: PatternClass;
  excerpts: string[];
  failingRunIds: string[];
  firstSeenAt: string;
}

type JoinedBy = 'exact' | 'fail_together' | 'ai';
interface Join { signatureHash: string; joinedBy: JoinedBy; reason: string }

export interface CauseGroup {
  representative: string;
  signatureHashes: string[];
  joins: Join[];
}

const REPRESENTATIVE_REASON = 'First error seen for this cause';
const AI_FALLBACK_REASON = 'Judged to be the same cause from the error text';

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * One entry per signature, built from its earliest failure by event time. A failure whose run is not in `runs`
 * has no event time, so it cannot be ordered and is left out.
 */
export function signatureStats(failures: FailureRecord[], runs: RunRecord[]): SignatureStats[] {
  const startedAt = new Map<string, string>();
  for (const r of runs) {
    const seen = startedAt.get(r.id);
    if (seen === undefined || r.startedAt < seen) startedAt.set(r.id, r.startedAt);
  }
  const timed = failures
    .filter((f) => startedAt.has(f.runId))
    .map((f) => ({ f, at: startedAt.get(f.runId) as string }))
    .sort((x, y) => cmp(x.at, y.at) || cmp(x.f.runId, y.f.runId) || cmp(x.f.id, y.f.id));

  const bySignature = new Map<string, { f: FailureRecord; at: string }[]>();
  for (const t of timed) {
    const list = bySignature.get(t.f.signatureHash);
    if (list) list.push(t);
    else bySignature.set(t.f.signatureHash, [t]);
  }

  return [...bySignature.entries()]
    .sort(([a], [b]) => cmp(a, b))
    .map(([signatureHash, list]) => {
      const first = list[0].f;
      return {
        signatureHash,
        errorLine: first.errorLine,
        frames: [...first.frames],
        patternClass: first.patternClass,
        excerpts: list.slice(0, AI_MAX_EXCERPTS).map((t) => t.f.excerpt.slice(0, AI_EXCERPT_MAX_CHARS)),
        failingRunIds: [...new Set(list.map((t) => t.f.runId))].sort(cmp),
        firstSeenAt: list[0].at,
      };
    });
}

function compatible(a: PatternClass, b: PatternClass): boolean {
  return a === b || a === 'other' || b === 'other';
}

function summaryOf(s: SignatureStats): CauseSummary {
  return { errorLine: s.errorLine, frames: s.frames, excerpts: s.excerpts, patternClass: s.patternClass };
}

export async function groupSignatures(
  failures: FailureRecord[], runs: RunRecord[], ai: CauseAI | null,
): Promise<CauseGroup[]> {
  const stats = signatureStats(failures, runs); // sorted by hash, so index order is hash order
  const n = stats.length;
  const parent = stats.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  // Accepted edges form a spanning forest; each signature's join is the tree edge toward its representative.
  const edges: { to: number; joinedBy: JoinedBy; reason: string }[][] = stats.map(() => []);
  const connect = (i: number, j: number, joinedBy: JoinedBy, reason: string): void => {
    parent[find(j)] = find(i);
    edges[i].push({ to: j, joinedBy, reason });
    edges[j].push({ to: i, joinedBy, reason });
  };
  const pairs: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);

  const runSets = stats.map((s) => new Set(s.failingRunIds));
  for (const [i, j] of pairs) {
    if (find(i) === find(j)) continue;
    const a = runSets[i];
    const b = runSets[j];
    if (a.size < MIN_RUNS_FOR_FAIL_TOGETHER || b.size < MIN_RUNS_FOR_FAIL_TOGETHER) continue;
    if (!compatible(stats[i].patternClass, stats[j].patternClass)) continue;
    if (jaccard(a, b) < FAIL_TOGETHER_JACCARD) continue;
    let together = 0;
    for (const id of a) if (b.has(id)) together += 1;
    const total = a.size + b.size - together;
    connect(i, j, 'fail_together', `Failed in the same runs (${together} of ${total} runs together)`);
  }

  // Text merges run as a full pass before any AI call, so a pair code can already join never costs a call.
  const textScore = new Map<string, number>();
  const scoreOf = (i: number, j: number): number => {
    const key = `${i}|${j}`;
    let score = textScore.get(key);
    if (score === undefined) {
      score = tokenJaccard(stats[i].errorLine, stats[j].errorLine);
      textScore.set(key, score);
    }
    return score;
  };
  for (const [i, j] of pairs) {
    if (find(i) === find(j)) continue;
    const score = scoreOf(i, j);
    if (score >= MERGE_IN_CODE) {
      connect(i, j, 'exact', `Same error after cleanup (${Math.round(score * 100)}% of words match)`);
    }
  }

  if (ai) {
    const answers = new Map<string, { same: boolean; reason: string }>();
    for (const [i, j] of pairs) {
      if (find(i) === find(j)) continue;
      const score = scoreOf(i, j);
      if (score < BORDERLINE_LOW || score >= MERGE_IN_CODE) continue;
      const key = `${stats[i].signatureHash}|${stats[j].signatureHash}`; // i < j, so the smaller hash is `a`
      let answer = answers.get(key);
      if (!answer) {
        try {
          const res = await ai.sameCause(summaryOf(stats[i]), summaryOf(stats[j]));
          // Only a real AI judgment joins; a rules fallback inside the adapter means nobody judged the pair.
          answer = { same: res.same && res.source === 'ai', reason: res.reason };
        } catch (err) {
          console.error('sameCause failed; keeping the pair separate', err);
          answer = { same: false, reason: '' };
        }
        answers.set(key, answer);
      }
      if (answer.same) connect(i, j, 'ai', answer.reason.trim() || AI_FALLBACK_REASON);
    }
  }

  const members = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const list = members.get(root);
    if (list) list.push(i);
    else members.set(root, [i]);
  }

  const groups: CauseGroup[] = [];
  for (const list of members.values()) {
    const rep = list.reduce((best, i) =>
      (cmp(stats[i].firstSeenAt, stats[best].firstSeenAt) || cmp(stats[i].signatureHash, stats[best].signatureHash)) < 0
        ? i : best);
    const joins: Join[] = [{ signatureHash: stats[rep].signatureHash, joinedBy: 'exact', reason: REPRESENTATIVE_REASON }];
    const visited = new Set([rep]);
    const queue = [rep];
    while (queue.length > 0) {
      const at = queue.shift() as number;
      for (const e of edges[at]) {
        if (visited.has(e.to)) continue;
        visited.add(e.to);
        queue.push(e.to);
        joins.push({ signatureHash: stats[e.to].signatureHash, joinedBy: e.joinedBy, reason: e.reason });
      }
    }
    joins.sort((a, b) => cmp(a.signatureHash, b.signatureHash));
    groups.push({
      representative: stats[rep].signatureHash,
      signatureHashes: list.map((i) => stats[i].signatureHash), // index order is hash order
      joins,
    });
  }
  return groups.sort((a, b) => cmp(a.representative, b.representative));
}
