// What the Week A data must show (build-plan section 7, S1-S9). The run ids are looked up in the
// timeline (demo/schedule.ts), so they stay right if the timeline is rebuilt. These expectations come
// from how the week was staged, never from running the engine.
import {
  at, dayOf, DEFAULT_BRANCH, SHA_FIX, SHA_REGRESSION, weekATimeline, WORK_ITEMS,
  type TimelineRun, type WorkItem,
} from './schedule';

export type TrueCauseId = 'tsc-missing' | 'npm-timeout' | 'docker-429' | 'fixture-race' | 'timing' | 'billing-regression';

export interface ScenarioExpectation {
  id: 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6' | 'S7' | 'S8' | 'S9';
  description: string;
  verdicts?: {
    runId: string;
    verdict: 'not_yours' | 'possibly_yours';
    evidenceType?: 'main_before_pr' | 'main_before_run' | 'other_branch' | 'other_repo';
    evidenceRunId?: string;
    evidenceTextIncludes?: string;
    nextStepIncludes?: string;
  }[];
  issues?: { trueCauseId: TrueCauseId; createdAtRunId: string; summaryIncludes?: string }[];
  banners?: { trueCauseId: TrueCauseId; days: number[] }[];
  comments?: { trueCauseId: TrueCauseId; atRunId: string }[];
  noIssue?: TrueCauseId[];
}

const { runs, oneMore } = weekATimeline();
const byTime = [...runs].sort((a, b) => a.startedAt.localeCompare(b.startedAt) || Number(a.runId) - Number(b.runId));

function id(run: TimelineRun | undefined, what: string): string {
  if (!run?.runId) throw new Error(`scenario anchor missing: ${what}`);
  return run.runId;
}

const failures = (cause: TrueCauseId): TimelineRun[] => byTime.filter((r) => r.cause === cause);
const onItem = (item: WorkItem): TimelineRun[] =>
  byTime.filter((r) => r.repo === WORK_ITEMS[item].repo && r.branch === WORK_ITEMS[item].branch);
const lastFailed = (item: WorkItem): TimelineRun | undefined => onItem(item).filter((r) => r.status === 'failed').at(-1);
const mainBilling = byTime.filter((r) => r.repo === 'billing' && r.branch === DEFAULT_BRANCH);

const tsc = failures('tsc-missing');
const firstMainTsc = tsc.find((r) => r.repo === 'shop-web' && r.branch === DEFAULT_BRANCH);
const shop142Build = onItem('SHOP-142').find((r) => r.job === 'build' && r.status === 'failed');
const mainBillingFails = mainBilling.filter((r) => r.status === 'failed');

export const SCENARIOS: ScenarioExpectation[] = [
  {
    id: 'S1',
    description: 'The new runner image has no global tsc. Main broke at 09:58, before the coupon PR opened, so the PR build is not yours.',
    verdicts: [{
      runId: id(shop142Build, 'SHOP-142 build'), verdict: 'not_yours', evidenceType: 'main_before_pr',
      evidenceRunId: id(firstMainTsc, 'first main tsc failure'),
    }],
    issues: [{ trueCauseId: 'tsc-missing', createdAtRunId: id(tsc[2], 'third tsc failure') }],
  },
  {
    id: 'S2',
    description: 'The tax-rounding branch breaks a billing test with its own change and nothing else shows it, so it is possibly yours.',
    verdicts: [{ runId: id(onItem('SHOP-150').find((r) => r.sha === SHA_REGRESSION), 'SHOP-150 run'), verdict: 'possibly_yours' }],
  },
  {
    id: 'S3',
    description: 'The tax-rounding change lands on main and every main billing run fails from then on. A rebased branch fails the same way and is not its fault.',
    verdicts: [{
      runId: id(lastFailed('SHOP-155'), 'SHOP-155 last failure'), verdict: 'not_yours', evidenceType: 'main_before_run',
    }],
    issues: [{
      trueCauseId: 'billing-regression', createdAtRunId: id(mainBillingFails[1], 'second failing main billing run'),
      summaryIncludes: SHA_REGRESSION.slice(0, 7),
    }],
  },
  {
    id: 'S4',
    description: 'The fix lands on main at 10:00 on day 5. A branch still on the old base keeps failing and is told to update from main.',
    verdicts: [{
      runId: id(lastFailed('SHOP-157'), 'SHOP-157 day 5 failure'), verdict: 'not_yours', evidenceType: 'main_before_pr',
      nextStepIncludes: `Fixed on main at commit ${SHA_FIX.slice(0, 7)}`,
    }],
  },
  {
    id: 'S5',
    description: 'The package mirror times out on days 1, 2 and 4: a banner each day, and a bug on the third separate day.',
    banners: [{ trueCauseId: 'npm-timeout', days: [1, 2, 4] }],
    issues: [{ trueCauseId: 'npm-timeout', createdAtRunId: id(failures('npm-timeout').find((r) => dayOf(r.startedAt) === 4), 'first day 4 npm failure') }],
  },
  {
    id: 'S6',
    description: 'Docker Hub (simulated) refuses image pulls on day 2 only: a banner, no bug.',
    banners: [{ trueCauseId: 'docker-429', days: [2] }],
    noIssue: ['docker-429'],
  },
  {
    id: 'S7',
    description: 'The shared test fixture fails at random on shop-api and cart; the same commit passes and fails by day 2.',
    issues: [{ trueCauseId: 'fixture-race', createdAtRunId: id(failures('fixture-race').find((r) => dayOf(r.startedAt) === 2), 'first day 2 fixture failure') }],
  },
  {
    id: 'S8',
    description: 'A timing test misses its deadline on days 2 and 4 only; the same commit passes and fails on day 2.',
    issues: [{ trueCauseId: 'timing', createdAtRunId: id(failures('timing').find((r) => dayOf(r.startedAt) === 4), 'first day 4 timing failure') }],
  },
  {
    id: 'S9',
    description: '"Send one more failure" posts one more tsc failure at day 5 10:40, which adds a comment to the existing bug.',
    comments: [{ trueCauseId: 'tsc-missing', atRunId: id(oneMore, 'one more') }],
  },
];

/** When "one more" is sent, for the shape test. */
export const ONE_MORE_AT = at(5, '10:40');
