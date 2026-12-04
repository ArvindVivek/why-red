// The sc.processRun job (design 3.3) and the issue step it shares with the seed job.
//   Step 1 runs the engine over the stored run: extract, group, kind, issue rules, verdicts.
//   Step 2 files the Jira issues the rules asked for, then recomputes the verdicts those issues change
//   (STATUS finding 1: a verdict computed before the create lacks "Follow SHOP-n").
//   Step 2 ends by asking for a Rovo search sync (sc.graphSync) through onCausesChanged.
import type { CauseAI, IssueAction, RunRecord, Store, Verdict } from '../contracts';
import { extractFailures, processRun, verdictFor } from '../engine';
import { sortRunsByEventTime } from '../engine/kinds';
import { BRAND } from '../brand';
import { applyCreate, type CreateOutcome } from '../jira/issues';
import { kit } from '../kitAdapter';
import { adoptingStore, PROCESS_RUN_JOB, type ProcessRunPayload } from '../ingest/ingestPayload';
import type { AppSettings } from '../settings';

type CreateAction = Extract<IssueAction, { type: 'create' }>;

export interface ProcessRunState {
  creates: CreateAction[];
  outcomes?: Record<string, CreateOutcome>;
}

export interface ProcessRunDeps {
  getStore(): Promise<Store>;
  getSettings(): Promise<AppSettings>;
  getCauseAi(settings: AppSettings): CauseAI;
  /** After the causes changed: marks comments due and starts a Rovo search sync (wiring). A failure never fails the job. */
  onCausesChanged?: () => Promise<void>;
}

/**
 * Recomputes the verdict of every work item whose latest run failed with a signature of one of these causes. Used
 * after an issue is filed, so the next step names it. Same selection rule as the engine (design 4.4): the latest run
 * of a work item on a non-default branch.
 */
export async function refreshVerdicts(store: Store, causeIds: string[]): Promise<Verdict[]> {
  if (causeIds.length === 0) return [];
  const [runs, failures, causes] = await Promise.all([store.runs({}), store.failures({}), store.causes()]);
  const wanted = new Set(causeIds);
  const affected = new Set(causes.filter((c) => wanted.has(c.id)).flatMap((c) => c.signatureHashes));
  if (affected.size === 0) return [];
  const causeBySignature = new Map(causes.flatMap((c) => c.signatureHashes.map((h) => [h, c] as const)));
  const failuresByRun = new Map<string, typeof failures>();
  for (const f of failures) failuresByRun.set(f.runId, [...(failuresByRun.get(f.runId) ?? []), f]);

  const latest = new Map<string, RunRecord>();
  for (const r of sortRunsByEventTime(runs)) {
    if (r.workItemKey !== null && r.branch !== r.defaultBranch) latest.set(r.workItemKey, r);
  }
  const out: Verdict[] = [];
  for (const key of [...latest.keys()].sort()) {
    const r = latest.get(key) as RunRecord;
    if (r.status !== 'failed' || !(failuresByRun.get(r.id) ?? []).some((f) => affected.has(f.signatureHash))) continue;
    const v = verdictFor(r, runs, failuresByRun, causeBySignature);
    await store.putVerdict(v);
    out.push(v);
  }
  return out;
}

/**
 * Files the issues for these create actions (the create guard makes a retry or a racing run a no-op), then
 * refreshes the verdicts of every cause that now has an issue. No project set yet means nothing is filed.
 */
export async function applyCreates(
  store: Store, creates: CreateAction[], settings: AppSettings, opts: { seeded?: boolean } = {},
): Promise<Record<string, CreateOutcome>> {
  const outcomes: Record<string, CreateOutcome> = {};
  if (creates.length === 0) return outcomes;
  if (settings.projectKey === null) {
    console.error(`[${BRAND.slug}] ${creates.length} issue(s) waiting: no Jira project is set on the app page`);
    for (const a of creates) outcomes[a.causeId] = 'skipped';
    return outcomes;
  }
  for (const a of creates) {
    outcomes[a.causeId] = await applyCreate(store, a, {
      projectKey: settings.projectKey, issueType: settings.issueTypeName, seeded: opts.seeded,
    });
  }
  // A retried step finds its causes already filed ('skipped'), so refresh every cause that has an issue now.
  const filed = new Set((await store.causes()).filter((c) => c.jiraKey !== null).map((c) => c.id));
  await refreshVerdicts(store, creates.map((a) => a.causeId).filter((id) => filed.has(id)));
  return outcomes;
}

export function createsOf(actions: IssueAction[]): CreateAction[] {
  const byCause = new Map<string, CreateAction>();
  for (const a of actions) if (a.type === 'create' && !byCause.has(a.causeId)) byCause.set(a.causeId, a);
  return [...byCause.values()];
}

export function registerProcessRun(deps: ProcessRunDeps): void {
  kit().defineJob<ProcessRunPayload, ProcessRunState>(PROCESS_RUN_JOB, [
    {
      name: 'Reading the build',
      async run(ctx) {
        const store = await deps.getStore();
        const { run, payload } = ctx.payload;
        const ai = deps.getCauseAi(await deps.getSettings());
        const out = await processRun(adoptingStore(store, run.id), ai, run, extractFailures(payload));
        return { creates: createsOf(out.actions) };
      },
    },
    {
      name: 'Filing Jira issues',
      async run(ctx) {
        const state = ctx.state ?? { creates: [] };
        const store = await deps.getStore();
        const outcomes = await applyCreates(store, state.creates, await deps.getSettings());
        await deps.onCausesChanged?.().catch((e: unknown) => console.error('processRun: graph sync request failed', e));
        return { ...state, outcomes };
      },
    },
  ]);
}
