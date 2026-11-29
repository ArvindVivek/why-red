// replay (design 8): the offline eval and the on-site re-score feed stored payloads through the same processRun
// the app uses. Payloads are sorted by event time first, so any input order gives the same causes, actions and
// verdicts.
import type { CauseAI, IngestPayload, IssueAction, RunRecord, RunSource, Store, Verdict } from '../contracts';
import { memoryStore } from '../store/memoryStore';
import { extractFailures } from './extract';
import { processRun } from './pipeline';
import { workItemKeyOf } from './workItemKey';

export interface ReplayOptions {
  /** Which sample set the runs belong to (design 3.2 `source`). Default 'weekA'. */
  source?: RunSource;
  /**
   * Play the Jira writer without Jira: each create claims the cause and stores a made-up key (`EVAL-1`, ...), and
   * each comment is logged, so later runs see the same issue state the app would. Default true.
   */
  dryJira?: boolean;
}

export interface ReplayResult { store: Store; actions: IssueAction[]; verdicts: Verdict[] }

/** Prefix of the made-up issue keys a dry replay files. */
export const DRY_JIRA_PREFIX = 'EVAL';

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Event time, then run id, then the fields that tell two jobs or attempts of one run apart. */
export function comparePayloads(a: IngestPayload, b: IngestPayload): number {
  return Date.parse(a.startedAt) - Date.parse(b.startedAt) || cmp(a.runId, b.runId) || cmp(a.repo, b.repo)
    || cmp(a.job, b.job) || a.attempt - b.attempt || cmp(JSON.stringify(a), JSON.stringify(b));
}

export function idemKeyOf(p: IngestPayload): string {
  return [p.ci, p.repo, p.runId, p.job, p.attempt].join(':');
}

export function runRecordOf(p: IngestPayload, source: RunSource): RunRecord {
  const { logTail: _logTail, junitXml: _junitXml, ...rest } = p;
  const idemKey = idemKeyOf(p);
  return {
    ...rest, id: `${source}:${idemKey}`, idemKey, workItemKey: workItemKeyOf(p.branch), source,
    receivedAt: p.startedAt, // event time: a replay never reads the clock
  };
}

export async function replay(
  payloads: IngestPayload[], ai: CauseAI, store: Store = memoryStore(), opts: ReplayOptions = {},
): Promise<ReplayResult> {
  const source = opts.source ?? 'weekA';
  const dryJira = opts.dryJira ?? true;
  const actions: IssueAction[] = [];
  const verdicts: Verdict[] = [];
  let filed = 0;
  for (const p of [...payloads].sort(comparePayloads)) {
    const out = await processRun(store, ai, runRecordOf(p, source), extractFailures(p));
    actions.push(...out.actions);
    verdicts.push(...out.verdicts);
    if (!dryJira) continue;
    for (const a of out.actions) {
      if (a.type === 'create' && await store.claimJiraCreate(a.causeId)) {
        filed += 1;
        await store.setJiraKey(a.causeId, `${DRY_JIRA_PREFIX}-${filed}`, 'created');
        // The Bug's description already lists these failures, so the first comment starts after them.
        await store.logComment(a.causeId, a.throughEventAt, 0);
      } else if (a.type === 'comment') {
        await store.logComment(a.causeId, a.throughEventAt, a.runIds.length);
      }
    }
  }
  return { store, actions, verdicts };
}
