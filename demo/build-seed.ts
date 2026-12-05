// Builds the seed files for one week from its timeline and its captured logs:
//   seed/week<X>/payloads.json   every run, as IngestPayload[], sorted by (startedAt, runId)
//   seed/week<X>/oneMore.json    the run "Send one more failure" posts live
//   seed/week<X>.truth.json      the true cause of every failed run, read from the capture meta files
//
//   npm --prefix <repo> run seed:build -- --week A
//
// Week A's timeline is demo/schedule.ts. Any other week reads demo/raw/week<X>/schedule.json (the
// Timeline shape, run ids optional, plus "expected": { causes, issues, banners }). Each failed run is paired, in time order, with the next unused
// captured log of the same cause and job. Log text is copied as captured, never edited.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IngestPayload } from '../src/contracts';
import { allocateRunIds, DEFAULT_BRANCH, REPO_SOURCE, weekATimeline, type RepoName, type Timeline, type TimelineRun } from './schedule';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_LOG_BYTES = 64 * 1024;

export interface CaptureMeta {
  trueCauseId: string | null;
  job: string;
  source?: string;
  script?: string;
  image: string;
  exitCode: number;
  testNames?: string[];
  simulated?: boolean;
  capturedAt: string;
}

interface Captured { n: number; meta: CaptureMeta; logFile: string | null }

export interface Truth {
  week: string;
  failures: Record<string, string>;
  runs: Record<string, { introducedByBranch: Record<string, boolean> }>;
  expected: { causes: number; issues: number; banners: number };
}

/** What Week A is staged to produce (build-plan section 7): 6 causes, 5 bugs, 1 cause that stays a banner. */
const WEEK_A_EXPECTED = { causes: 6, issues: 5, banners: 1 };

function readCaptures(rawDir: string, folder: string): Captured[] {
  const dir = path.join(rawDir, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.meta.json'))
    .map((f) => {
      const n = Number(f.slice(0, -'.meta.json'.length));
      const logFile = path.join(dir, `${n}.log`);
      return { n, meta: JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as CaptureMeta, logFile: existsSync(logFile) ? logFile : null };
    })
    .sort((a, b) => a.n - b.n);
}

/** The test script a passing run stood for, so passing runs are paired with a stub of the same job. */
function scriptOf(run: TimelineRun): string {
  const source = REPO_SOURCE[run.repo as RepoName];
  if (source === 'py-billing' && run.job === 'test') return 'pytest';
  if (source === 'ts-shop' && run.job === 'test') return run.repo === 'shop-web' ? 'test:unit' : 'test:integration';
  return run.job === 'build' ? 'build' : 'pull-base-images';
}

export function runUrl(repo: string, runId: string): string {
  return `https://ci.same-cause.example/${repo}/runs/${runId}`;
}

function toPayload(run: TimelineRun, logTail: string | undefined): IngestPayload {
  if (!run.runId) throw new Error(`run without an id: ${run.repo} ${run.job} ${run.startedAt}`);
  const p: IngestPayload = {
    ci: 'github', repo: run.repo, branch: run.branch, defaultBranch: DEFAULT_BRANCH, sha: run.sha,
    branchShas: [...run.branchShas],
    prNumber: run.prNumber, prTarget: run.prNumber === null ? null : DEFAULT_BRANCH,
    prState: run.prNumber === null ? null : 'open', prOpenedAt: run.prOpenedAt,
    job: run.job, attempt: 1, runId: run.runId, runUrl: runUrl(run.repo, run.runId), runnerImage: run.runnerImage,
    status: run.status, startedAt: run.startedAt,
  };
  if (logTail !== undefined) p.logTail = logTail;
  if (run.simulated) p.simulated = true;
  return p;
}

export function loadTimeline(week: string): Timeline | null {
  if (week === 'A') return weekATimeline();
  const file = path.join(ROOT, 'demo', 'raw', `week${week}`, 'schedule.json');
  if (!existsSync(file)) return null;
  const timeline = JSON.parse(readFileSync(file, 'utf8')) as Timeline;
  allocateRunIds(timeline.oneMore ? [...timeline.runs, timeline.oneMore] : timeline.runs);
  return timeline;
}

export function buildSeed(week: string, timeline: Timeline, expected = WEEK_A_EXPECTED) {
  const rawDir = path.join(ROOT, 'demo', 'raw', `week${week}`);
  const pools = new Map<string, Captured[]>();
  const pool = (folder: string): Captured[] => {
    let p = pools.get(folder);
    if (!p) { p = readCaptures(rawDir, folder); pools.set(folder, p); }
    return p;
  };

  const all = timeline.oneMore ? [...timeline.runs, timeline.oneMore] : [...timeline.runs];
  const ordered = [...all].sort((a, b) => a.startedAt.localeCompare(b.startedAt) || Number(a.runId) - Number(b.runId));
  const payloadOf = new Map<TimelineRun, IngestPayload>();
  const truth: Truth = { week, failures: {}, runs: {}, expected };
  let passStubs = 0;
  let passWithoutStub = 0;

  for (const run of ordered) {
    if (run.status === 'passed') {
      // Passing runs send no log. Pair each with a captured passing run of the same job when one exists.
      const stubs = pool('passing');
      const i = stubs.findIndex((c) => c.meta.job === run.job && c.meta.script === scriptOf(run));
      if (i >= 0) { stubs.splice(i, 1); passStubs += 1; } else passWithoutStub += 1;
      payloadOf.set(run, toPayload(run, undefined));
      continue;
    }
    if (!run.cause) throw new Error(`failed run ${run.runId} has no true cause in the timeline`);
    const logs = pool(run.cause);
    const i = logs.findIndex((c) => c.meta.job === run.job && c.logFile !== null);
    if (i < 0) {
      throw new Error(`Not enough captured "${run.cause}" logs for job "${run.job}". Capture more with demo/capture/capture.mjs.`);
    }
    const [captured] = logs.splice(i, 1);
    if (captured.meta.trueCauseId !== run.cause) {
      throw new Error(`log ${run.cause}/${captured.n} is recorded as ${captured.meta.trueCauseId}`);
    }
    const logTail = readFileSync(captured.logFile as string, 'utf8');
    if (Buffer.byteLength(logTail) > MAX_LOG_BYTES) throw new Error(`log ${run.cause}/${captured.n} is over 64 KB`);
    if (captured.meta.simulated) run.simulated = true;
    payloadOf.set(run, toPayload(run, logTail));
    truth.failures[run.runId as string] = captured.meta.trueCauseId;
    if (run.branch !== DEFAULT_BRANCH) {
      truth.runs[run.runId as string] = { introducedByBranch: { [captured.meta.trueCauseId]: run.introducedByBranch === true } };
    }
  }

  const payloads = timeline.runs.map((r) => payloadOf.get(r) as IngestPayload)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || Number(a.runId) - Number(b.runId));
  const oneMore = timeline.oneMore ? payloadOf.get(timeline.oneMore) ?? null : null;
  return { payloads, oneMore, truth, passStubs, passWithoutStub };
}

function main(argv: string[]): number {
  const w = argv.indexOf('--week');
  const week = w >= 0 ? argv[w + 1] : undefined;
  if (!week || !/^[A-Z]$/.test(week)) {
    console.error('Usage: npm run seed:build -- --week A');
    return 1;
  }
  const timeline = loadTimeline(week);
  if (!timeline) {
    console.error(`Week ${week} has no timeline yet (demo/raw/week${week}/schedule.json). Nothing was written.`);
    return 1;
  }
  // Later weeks state their own expected outcome in schedule.json, written before the first scoring run.
  const stated = (timeline as Timeline & { expected?: Truth['expected'] }).expected;
  if (week !== 'A' && !stated) {
    console.error(`demo/raw/week${week}/schedule.json has no "expected" ({ causes, issues, banners }). Nothing was written.`);
    return 1;
  }
  const { payloads, oneMore, truth, passStubs, passWithoutStub } = buildSeed(week, timeline, stated ?? WEEK_A_EXPECTED);
  const seedDir = path.join(ROOT, 'seed', `week${week}`);
  mkdirSync(seedDir, { recursive: true });
  writeFileSync(path.join(seedDir, 'payloads.json'), `${JSON.stringify(payloads, null, 2)}\n`);
  if (oneMore) writeFileSync(path.join(seedDir, 'oneMore.json'), `${JSON.stringify(oneMore, null, 2)}\n`);
  writeFileSync(path.join(ROOT, 'seed', `week${week}.truth.json`), `${JSON.stringify(truth, null, 2)}\n`);

  const perCause: Record<string, number> = {};
  for (const cause of Object.values(truth.failures)) perCause[cause] = (perCause[cause] ?? 0) + 1;
  const red = payloads.filter((p) => p.status === 'failed').length;
  console.log(`Week ${week}: ${payloads.length} runs (${red} failed, ${payloads.length - red} passed), plus ${oneMore ? 1 : 0} one-more run.`);
  console.log(`Failures by true cause (one-more included): ${JSON.stringify(perCause)}`);
  console.log(`Passing runs paired with a captured passing run: ${passStubs}; without one: ${passWithoutStub}.`);
  console.log(`Run ids ${payloads.map((p) => Number(p.runId)).reduce((a, b) => Math.min(a, b))}-${payloads.map((p) => Number(p.runId)).reduce((a, b) => Math.max(a, b))}.`);
  return 0;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}
