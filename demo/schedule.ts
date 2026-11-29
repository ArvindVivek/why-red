// The Week A timeline: which run happened when, on which repo, branch, commit and runner image, and
// what its true cause was. It is "real failure logs from eight sample repos, replayed as one week":
// build-seed.ts pairs each failed run here with one captured log from demo/raw/weekA.
//
// Everything is deterministic. Commit shas come from a seeded hash and the few random choices (which
// fixture runs hit the race) come from a seeded generator, so the same timeline is built every time.
// The scenario facts S1-S9 (build-plan section 7) are placed by hand below and pinned by
// test/seed/weekA-shape.test.ts.
import { createHash } from 'node:crypto';
import type { TrueCauseId } from './scenarios';

export const WEEK_A_DAY1 = '2026-11-16';
export const DEFAULT_BRANCH = 'main';
export const RUN_ID_FIRST = 4400;
export const RUN_ID_LAST = 4650;

export type Source = 'ts-shop' | 'py-billing' | 'infra';
export type RepoName =
  | 'shop-web' | 'shop-api' | 'cart'
  | 'billing' | 'invoices' | 'ledger'
  | 'infra-tools' | 'deploy-scripts';

/** The eight sample repos and the source each one's logs were captured from. */
export const REPO_SOURCE: Record<RepoName, Source> = {
  'shop-web': 'ts-shop', 'shop-api': 'ts-shop', cart: 'ts-shop',
  billing: 'py-billing', invoices: 'py-billing', ledger: 'py-billing',
  'infra-tools': 'infra', 'deploy-scripts': 'infra',
};

/** One CI run. This is also the shape of demo/raw/week<X>/schedule.json for later weeks. */
export interface TimelineRun {
  repo: string;
  branch: string;
  sha: string;
  /** The branch's own commits, newest first (empty on main). */
  branchShas: string[];
  prNumber: number | null;
  prOpenedAt: string | null;
  job: string;
  runnerImage: string;
  startedAt: string;
  status: 'failed' | 'passed';
  cause: TrueCauseId | null;
  runId?: string;
  /** Failed branch runs only: true when the branch's own change caused the failure. */
  introducedByBranch?: boolean;
  /** Not sent: the commit's parent, kept so the shape test can check S3. */
  parentSha?: string;
  simulated?: boolean;
}

export interface Timeline {
  week: string;
  day1: string;
  runs: TimelineRun[];
  /** The run "Send one more failure" posts live. It is not in payloads.json. */
  oneMore?: TimelineRun;
}

// ---------------------------------------------------------------- time, shas, randomness

/** ISO time for day d (1-5) at "HH:MM" UTC. */
export function at(day: number, hhmm: string, day1 = WEEK_A_DAY1): string {
  const [h, m] = hhmm.split(':').map(Number);
  const t = Date.parse(`${day1}T00:00:00Z`) + (day - 1) * 86_400_000 + (h * 60 + m) * 60_000;
  return new Date(t).toISOString().replace('.000Z', 'Z');
}

export function dayOf(iso: string, day1 = WEEK_A_DAY1): number {
  return Math.floor((Date.parse(iso) - Date.parse(`${day1}T00:00:00Z`)) / 86_400_000) + 1;
}

function addMinutes(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) + minutes * 60_000).toISOString().replace('.000Z', 'Z');
}

/** A 40-hex commit sha from a seeded hash; an optional prefix pins the first characters. */
function shaFor(label: string, prefix = ''): string {
  const hex = createHash('sha1').update(`same-cause/weekA/${label}`).digest('hex');
  return prefix + hex.slice(prefix.length);
}

/** mulberry32: a small seeded generator, so "random" fixture outcomes are the same on every build. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- the scenario anchors

export const SHA_REGRESSION = shaFor('billing/SHOP-150/tax-rounding', '9f3e1c2');
export const SHA_FIX = shaFor('billing/main/tax-rounding-fix', 'c4d5e6f');

/** ts-shop repos move to the new runner image (no global tsc) at day 3 09:30 (S1). */
export const IMAGE_SWITCH_AT = at(3, '09:30');
export const IMAGE_OLD = 'ubuntu-24.04';
export const IMAGE_NEW = 'ubuntu-26.04';

/** The package mirror stops answering in these windows (S5: days 1, 2 and 4 only). */
export const NPM_OUTAGES: [string, string][] = [
  [at(1, '10:30'), at(1, '12:00')],
  [at(2, '12:30'), at(2, '13:50')],
  [at(4, '13:30'), at(4, '15:00')],
];
/** Docker Hub (simulated) refuses pulls all of day 2 (S6). */
export const DOCKER_429_DAY = 2;
/** The timing test misses its deadline only on these days (S8). */
export const TIMING_DAYS = [2, 4];
/**
 * Share of integration-test runs that hit the shared-fixture race. The captured suite fails on most
 * cold-cache runs (66 of 90 or more); 0.75 keeps a few green runs on every repo and day.
 */
const FIXTURE_FAIL_RATE = 0.75;

export const WORK_ITEMS = {
  'SHOP-142': { repo: 'shop-web', branch: 'feature/SHOP-142-coupon-field', pr: 218 },
  'SHOP-144': { repo: 'shop-api', branch: 'feature/SHOP-144-order-history', pr: 87 },
  'SHOP-147': { repo: 'cart', branch: 'feature/SHOP-147-saved-carts', pr: 64 },
  'SHOP-148': { repo: 'shop-web', branch: 'feature/SHOP-148-price-badges', pr: 215 },
  'SHOP-150': { repo: 'billing', branch: 'feature/SHOP-150-tax-rounding', pr: 140 },
  'SHOP-151': { repo: 'invoices', branch: 'feature/SHOP-151-pdf-footer', pr: 52 },
  'SHOP-153': { repo: 'infra-tools', branch: 'feature/SHOP-153-runner-cache', pr: 33 },
  'SHOP-155': { repo: 'billing', branch: 'feature/SHOP-155-invoice-discounts', pr: 143 },
  'SHOP-157': { repo: 'billing', branch: 'feature/SHOP-157-credit-notes', pr: 146 },
  'SHOP-160': { repo: 'cart', branch: 'feature/SHOP-160-gift-cards', pr: 71 },
} as const satisfies Record<string, { repo: RepoName; branch: string; pr: number }>;
export type WorkItem = keyof typeof WORK_ITEMS;

// ---------------------------------------------------------------- a tiny git model

interface Commit { sha: string; parent: string | null; regression: boolean }
interface Branch { commits: Commit[]; prOpenedAt: string | null; pr: number }
interface RepoState { main: Commit; mainCount: number; branches: Map<string, Branch>; commitCount: number }

/** Job outcome overrides for one push: fixture/timing true = the flaky test fails, false = passes. */
interface PushOpts { fixture?: boolean; timing?: boolean }

class WeekBuilder {
  readonly runs: TimelineRun[] = [];
  private readonly repos = new Map<RepoName, RepoState>();
  private readonly random = seeded(20261116);

  constructor() {
    for (const repo of Object.keys(REPO_SOURCE) as RepoName[]) {
      const root: Commit = { sha: shaFor(`${repo}/main/0`), parent: null, regression: false };
      this.repos.set(repo, { main: root, mainCount: 0, branches: new Map(), commitCount: 0 });
    }
  }

  private state(repo: RepoName): RepoState {
    const s = this.repos.get(repo);
    if (!s) throw new Error(`unknown repo ${repo}`);
    return s;
  }

  private newCommit(repo: RepoName, label: string, parent: Commit, sha?: string): Commit {
    const s = this.state(repo);
    s.commitCount += 1;
    const commitSha = sha ?? shaFor(`${repo}/${label}/${s.commitCount}`);
    let regression = parent.regression;
    if (commitSha === SHA_REGRESSION) regression = true;
    if (commitSha === SHA_FIX) regression = false;
    return { sha: commitSha, parent: parent.sha, regression };
  }

  /** A new commit straight on main, then its CI runs. */
  main(day: number, hhmm: string, repo: RepoName, opts: PushOpts = {}, sha?: string): void {
    const s = this.state(repo);
    s.main = this.newCommit(repo, 'main', s.main, sha);
    this.runJobs(at(day, hhmm), repo, DEFAULT_BRANCH, s.main, [], null, null, opts);
  }

  /** A new commit on a work item's branch (created from main on first push), then its CI runs. */
  branch(day: number, hhmm: string, item: WorkItem, opts: PushOpts = {}, sha?: string): void {
    const { repo, branch, pr } = WORK_ITEMS[item];
    const s = this.state(repo);
    let b = s.branches.get(branch);
    if (!b) {
      b = { commits: [], prOpenedAt: null, pr };
      s.branches.set(branch, b);
    }
    const parent = b.commits[0] ?? s.main;
    b.commits.unshift(this.newCommit(repo, branch, parent, sha));
    this.runJobs(at(day, hhmm), repo, branch, b.commits[0], b.commits.map((c) => c.sha),
      b.prOpenedAt ? pr : null, b.prOpenedAt, opts);
  }

  openPr(day: number, hhmm: string, item: WorkItem): void {
    const { repo, branch } = WORK_ITEMS[item];
    const b = this.state(repo).branches.get(branch);
    if (!b) throw new Error(`${item} has no branch yet`);
    b.prOpenedAt = at(day, hhmm);
  }

  /** Rebases the branch's own commits onto the current main (new shas, same changes). */
  rebase(item: WorkItem): void {
    const { repo, branch } = WORK_ITEMS[item];
    const s = this.state(repo);
    const b = s.branches.get(branch);
    if (!b) throw new Error(`${item} has no branch yet`);
    let parent = s.main;
    const rewritten: Commit[] = [];
    for (const own of [...b.commits].reverse()) {
      const copy = this.newCommit(repo, `${branch}/rebased`, parent);
      copy.regression = copy.regression || own.sha === SHA_REGRESSION;
      rewritten.unshift(copy);
      parent = copy;
    }
    b.commits = rewritten;
  }

  /** A fast-forward merge: main moves to the branch head, and main's CI runs at that same sha. */
  merge(day: number, hhmm: string, item: WorkItem, opts: PushOpts = {}): void {
    const { repo, branch } = WORK_ITEMS[item];
    const s = this.state(repo);
    const b = s.branches.get(branch);
    if (!b || b.commits.length === 0) throw new Error(`${item} has nothing to merge`);
    s.main = b.commits[0];
    s.branches.delete(branch);
    this.runJobs(at(day, hhmm), repo, DEFAULT_BRANCH, s.main, [], null, null, opts);
  }

  private runJobs(
    pushedAt: string, repo: RepoName, branch: string, commit: Commit, branchShas: string[],
    prNumber: number | null, prOpenedAt: string | null, opts: PushOpts,
  ): void {
    const source = REPO_SOURCE[repo];
    const jobs: [string, number][] =
      source === 'ts-shop' ? [['test', 0], ['build', 1]]
        : repo === 'billing' ? [['test', 0]]
          : source === 'py-billing' ? [['test', 0], ['image', 2]]
            : [['image', 0]];
    for (const [job, offset] of jobs) {
      const startedAt = addMinutes(pushedAt, offset);
      const runnerImage = source === 'ts-shop' && startedAt >= IMAGE_SWITCH_AT ? IMAGE_NEW : IMAGE_OLD;
      const cause = this.outcome(repo, job, startedAt, runnerImage, branch, commit, opts);
      const run: TimelineRun = {
        repo, branch, sha: commit.sha, branchShas: [...branchShas], prNumber, prOpenedAt, job, runnerImage,
        startedAt, status: cause ? 'failed' : 'passed', cause,
      };
      if (commit.parent) run.parentSha = commit.parent;
      if (cause === 'docker-429') run.simulated = true;
      this.runs.push(run);
    }
  }

  private outcome(
    repo: RepoName, job: string, startedAt: string, image: string, branch: string, commit: Commit, opts: PushOpts,
  ): TrueCauseId | null {
    const source = REPO_SOURCE[repo];
    const day = dayOf(startedAt);
    if (source === 'ts-shop') {
      // npm ci runs first in both jobs, so a mirror outage fails them before anything else.
      if (NPM_OUTAGES.some(([from, to]) => startedAt >= from && startedAt < to)) return 'npm-timeout';
      if (job === 'build') return image === IMAGE_NEW ? 'tsc-missing' : null;
      if (repo === 'shop-web') {
        const fails = opts.timing ?? false;
        if (fails && !TIMING_DAYS.includes(day)) throw new Error(`timing failure placed on day ${day}`);
        return fails ? 'timing' : null;
      }
      // Day 1 main stays green until the S7 same-commit pass at 16:10, so the race is never mistaken
      // for a change that broke main.
      const forcedGreen = day === 1 && branch === DEFAULT_BRANCH && startedAt < at(1, '16:10');
      const draw = this.random();
      const fails = opts.fixture ?? (!forcedGreen && draw < FIXTURE_FAIL_RATE);
      return fails ? 'fixture-race' : null;
    }
    if (repo === 'billing') return commit.regression ? 'billing-regression' : null;
    if (job === 'image') return day === DOCKER_429_DAY ? 'docker-429' : null;
    return null;
  }
}

// ---------------------------------------------------------------- the week

function buildWeekA(): { runs: TimelineRun[]; oneMore: TimelineRun } {
  const w = new WeekBuilder();

  // Day 1 (Mon). npm mirror down 10:30-12:00.
  w.main(1, '09:05', 'shop-api');
  w.main(1, '09:20', 'shop-web');
  w.main(1, '09:30', 'billing');
  w.branch(1, '09:40', 'SHOP-147', { fixture: false });
  w.openPr(1, '09:45', 'SHOP-147');
  w.branch(1, '09:50', 'SHOP-153');
  w.openPr(1, '09:55', 'SHOP-153');
  w.branch(1, '10:10', 'SHOP-151');
  w.openPr(1, '10:15', 'SHOP-151');
  w.branch(1, '10:35', 'SHOP-144');
  w.openPr(1, '10:40', 'SHOP-144');
  w.main(1, '10:45', 'shop-web');
  w.main(1, '10:50', 'cart');
  w.main(1, '11:15', 'ledger');
  w.main(1, '11:30', 'shop-api');
  w.main(1, '12:20', 'deploy-scripts');
  w.branch(1, '13:10', 'SHOP-144', { fixture: true });
  w.main(1, '13:20', 'billing');
  w.branch(1, '13:30', 'SHOP-147', { fixture: true }); // S7: commit Z fails the race...
  w.branch(1, '14:30', 'SHOP-151');
  w.branch(1, '14:40', 'SHOP-144', { fixture: true });
  w.main(1, '15:10', 'ledger');
  w.branch(1, '15:40', 'SHOP-153');
  w.main(1, '16:00', 'billing');
  w.merge(1, '16:10', 'SHOP-147', { fixture: false }); // ...and passes on main at the same commit.
  w.main(1, '16:20', 'deploy-scripts');
  w.main(1, '16:30', 'shop-api');
  w.main(1, '16:45', 'invoices');
  w.main(1, '17:05', 'cart', { fixture: true });
  w.main(1, '17:20', 'shop-api');

  // Day 2 (Tue). npm mirror down 12:30-13:50; Docker Hub (simulated) refuses pulls all day.
  w.branch(2, '09:10', 'SHOP-144', { fixture: true });
  w.branch(2, '09:25', 'SHOP-151');
  w.main(2, '09:35', 'cart', { fixture: true });
  w.main(2, '09:45', 'deploy-scripts');
  w.branch(2, '10:00', 'SHOP-153');
  w.main(2, '10:20', 'billing');
  w.main(2, '11:05', 'shop-api');
  w.branch(2, '11:30', 'SHOP-148', { timing: true }); // S8: commit X misses the deadline...
  w.openPr(2, '11:35', 'SHOP-148');
  w.main(2, '11:40', 'ledger');
  w.branch(2, '12:15', 'SHOP-153');
  w.main(2, '12:35', 'cart');
  w.branch(2, '12:40', 'SHOP-144');
  w.main(2, '13:10', 'deploy-scripts');
  w.main(2, '13:20', 'shop-api');
  w.merge(2, '13:30', 'SHOP-151');
  w.main(2, '13:40', 'cart');
  w.merge(2, '14:10', 'SHOP-148', { timing: false }); // ...and passes on main at the same commit.
  w.merge(2, '14:20', 'SHOP-153');
  w.branch(2, '15:00', 'SHOP-144');
  w.branch(2, '15:20', 'SHOP-142', { timing: true });
  w.main(2, '15:30', 'billing');
  w.main(2, '15:45', 'cart');
  w.main(2, '15:50', 'ledger');
  w.main(2, '16:10', 'invoices');
  w.main(2, '16:40', 'infra-tools');
  w.main(2, '16:50', 'shop-api', { fixture: true });
  w.main(2, '17:00', 'deploy-scripts');
  w.main(2, '17:15', 'cart');

  // Day 3 (Wed). ts-shop runners move to ubuntu-26.04 at 09:30 (no global tsc).
  w.main(3, '08:45', 'shop-api');
  w.main(3, '09:05', 'cart');
  w.main(3, '09:40', 'billing'); // P: the last green main commit before the regression (S3).
  w.main(3, '09:57', 'shop-web'); // S1: build 4412 at 09:58 is the first tsc failure.
  w.openPr(3, '10:05', 'SHOP-142');
  w.branch(3, '10:11', 'SHOP-142'); // S1: build 4419 at 10:12, after main failed before the PR opened.
  w.main(3, '10:15', 'deploy-scripts');
  w.branch(3, '10:30', 'SHOP-144'); // the third tsc failure (10:31)
  w.main(3, '10:40', 'ledger');
  w.main(3, '10:50', 'cart');
  w.main(3, '11:00', 'invoices');
  w.main(3, '11:20', 'shop-web');
  w.branch(3, '11:40', 'SHOP-150', {}, SHA_REGRESSION); // S2: the branch's own change breaks a test.
  w.openPr(3, '11:45', 'SHOP-150');
  w.main(3, '11:50', 'infra-tools');
  w.main(3, '12:10', 'shop-api');
  w.main(3, '13:05', 'cart');
  w.branch(3, '13:50', 'SHOP-144');
  w.main(3, '14:00', 'shop-web');
  w.branch(3, '14:10', 'SHOP-155'); // based on P, passes
  w.openPr(3, '14:15', 'SHOP-155');
  w.main(3, '14:45', 'deploy-scripts');
  w.main(3, '15:00', 'invoices');
  w.main(3, '15:10', 'cart');
  w.main(3, '15:20', 'infra-tools');
  w.main(3, '15:30', 'shop-api');
  w.main(3, '16:00', 'ledger');
  w.main(3, '16:15', 'shop-web');
  w.main(3, '16:40', 'cart');
  w.main(3, '17:00', 'shop-api');

  // Day 4 (Thu). npm mirror down 13:30-15:00; the timing test misses its deadline again.
  w.main(4, '08:40', 'shop-web', { timing: true });
  w.merge(4, '09:00', 'SHOP-150'); // S3: 9f3e1c2 lands on main and main billing fails.
  w.branch(4, '09:05', 'SHOP-144');
  w.branch(4, '09:20', 'SHOP-160');
  w.openPr(4, '09:25', 'SHOP-160');
  w.main(4, '09:40', 'shop-web', { timing: false });
  w.main(4, '10:00', 'invoices');
  w.main(4, '10:30', 'shop-web', { timing: true });
  w.main(4, '10:40', 'infra-tools');
  w.main(4, '10:50', 'shop-api');
  w.main(4, '11:00', 'cart');
  w.main(4, '11:15', 'billing'); // S3: main fails again at a later commit (the issue names 9f3e1c2).
  w.main(4, '11:20', 'shop-web', { timing: true });
  w.main(4, '11:30', 'ledger');
  w.main(4, '12:00', 'deploy-scripts');
  w.main(4, '12:10', 'shop-web', { timing: false });
  w.branch(4, '12:30', 'SHOP-144');
  w.branch(4, '12:40', 'SHOP-160');
  w.main(4, '13:00', 'shop-web', { timing: true });
  w.main(4, '13:10', 'billing');
  w.main(4, '13:35', 'shop-api');
  w.rebase('SHOP-155');
  w.branch(4, '13:40', 'SHOP-155'); // S3: rebased onto the broken main, own commit, same failure.
  w.main(4, '13:40', 'shop-web');
  w.main(4, '13:45', 'cart');
  w.branch(4, '14:20', 'SHOP-144');
  w.main(4, '14:30', 'shop-web');
  w.branch(4, '14:50', 'SHOP-157'); // S4: branched from the broken main.
  w.main(4, '14:50', 'cart');
  w.openPr(4, '14:55', 'SHOP-157');
  w.main(4, '15:20', 'invoices');
  w.main(4, '15:30', 'shop-web', { timing: true });
  w.merge(4, '15:40', 'SHOP-144');
  w.main(4, '15:50', 'deploy-scripts');
  w.branch(4, '16:00', 'SHOP-155');
  w.branch(4, '16:00', 'SHOP-160');
  w.main(4, '16:10', 'infra-tools');
  w.main(4, '16:20', 'shop-web', { timing: false });
  w.main(4, '16:30', 'ledger');
  w.main(4, '16:40', 'billing');
  w.branch(4, '17:00', 'SHOP-157');
  w.main(4, '17:10', 'shop-web', { timing: true });
  w.main(4, '17:30', 'shop-api');
  w.main(4, '17:40', 'cart');

  // Day 5 (Fri). The fix lands at 10:00; no tsc failure between 10:10 and the "one more" at 10:40.
  w.main(5, '08:30', 'shop-api', { fixture: true });
  w.branch(5, '08:40', 'SHOP-160', { fixture: true });
  w.main(5, '08:50', 'shop-web');
  w.main(5, '09:15', 'deploy-scripts');
  w.main(5, '09:20', 'shop-api');
  w.main(5, '09:30', 'cart', { fixture: true });
  w.main(5, '09:45', 'shop-web');
  w.main(5, '10:00', 'billing', {}, SHA_FIX); // S4: the fix; main billing passes from here on.
  w.main(5, '10:00', 'shop-api');
  w.main(5, '10:05', 'cart');
  w.main(5, '10:20', 'ledger');
  w.branch(5, '10:30', 'SHOP-157'); // S4: still on the old base, fails after the fix landed.
  w.branch(5, '10:39', 'SHOP-160', { fixture: false }); // S9: its build (10:40) is the "one more"
  w.main(5, '11:10', 'invoices');
  w.main(5, '11:45', 'infra-tools');
  w.main(5, '13:00', 'deploy-scripts');
  w.main(5, '13:30', 'billing');
  w.main(5, '14:10', 'infra-tools');
  w.main(5, '14:40', 'invoices');
  w.main(5, '15:00', 'billing');
  w.main(5, '15:30', 'ledger');
  w.main(5, '16:00', 'deploy-scripts');

  // S9: the build job of the 10:39 SHOP-160 push finishes at 10:40 and is sent live, not seeded.
  const oneMoreAt = at(5, '10:40');
  const index = w.runs.findIndex((r) => r.repo === 'cart' && r.job === 'build' && r.startedAt === oneMoreAt);
  if (index < 0) throw new Error('SHOP-160 has no build at day 5 10:40');
  const [oneMore] = w.runs.splice(index, 1);
  if (oneMore.cause !== 'tsc-missing') throw new Error(`the one-more run must be tsc-missing, got ${oneMore.cause}`);

  for (const r of w.runs) {
    if (r.status === 'failed' && r.branch !== DEFAULT_BRANCH) r.introducedByBranch = r.sha === SHA_REGRESSION;
  }
  oneMore.introducedByBranch = false;
  return { runs: w.runs, oneMore };
}

// ---------------------------------------------------------------- run ids

const byTime = (a: TimelineRun, b: TimelineRun): number =>
  a.startedAt.localeCompare(b.startedAt) || a.repo.localeCompare(b.repo) || a.job.localeCompare(b.job);

/**
 * Gives every run without a runId a unique numeric id in [first, last]. Pinned ids are kept. Each other
 * run, in time order, takes the smallest free id above its repo's last id, so ids rise with time
 * inside each repo.
 */
export function allocateRunIds(runs: TimelineRun[], first = RUN_ID_FIRST, last = RUN_ID_LAST): void {
  const taken = new Set<number>();
  const lastByRepo = new Map<string, number>();
  for (const r of runs) {
    if (r.runId === undefined) continue;
    const id = Number(r.runId);
    if (taken.has(id)) throw new Error(`run id ${id} is pinned twice`);
    taken.add(id);
    lastByRepo.set(r.repo, Math.max(lastByRepo.get(r.repo) ?? first - 1, id));
  }
  for (const r of [...runs].sort(byTime)) {
    if (r.runId !== undefined) continue;
    let id = (lastByRepo.get(r.repo) ?? first - 1) + 1;
    while (taken.has(id)) id += 1;
    if (id > last) throw new Error(`ran out of run ids: ${runs.length} runs do not fit in ${first}-${last}`);
    taken.add(id);
    lastByRepo.set(r.repo, id);
    r.runId = String(id);
  }
}

/** S1 pins: shop-web's runs up to SHOP-142's 10:12 build get these ids, in time order. */
const SHOP_WEB_PINS = [4400, 4401, 4402, 4403, 4404, 4405, 4406, 4407, 4408, 4409, 4411, 4412, 4418, 4419];

let cached: Timeline | undefined;

/** The Week A timeline with run ids, built once per process. Callers must not mutate it. */
export function weekATimeline(): Timeline {
  if (cached) return cached;
  const { runs, oneMore } = buildWeekA();
  const pinUntil = at(3, '10:12');
  const early = runs.filter((r) => r.repo === 'shop-web' && r.startedAt <= pinUntil).sort(byTime);
  if (early.length !== SHOP_WEB_PINS.length) {
    throw new Error(`shop-web has ${early.length} runs up to day 3 10:12; the S1 pins expect ${SHOP_WEB_PINS.length}`);
  }
  early.forEach((r, i) => { r.runId = String(SHOP_WEB_PINS[i]); });
  allocateRunIds([...runs, oneMore]);
  cached = { week: 'A', day1: WEEK_A_DAY1, runs: [...runs].sort((a, b) => byTime(a, b)), oneMore };
  return cached;
}
