// The sc.seed and sc.unseed jobs (design 3.3, design 7).
//   Step 1 makes the sample project and its 10 work items (kit seed, so "Remove sample data" can find them) and
//   records the real key of each one.
//   Steps 2 to N ingest the week in chronological chunks of 25 through ingestPayload (CLAUDE.md rule 6), running
//   processRun inline, and file the issues each chunk asked for.
//   The last step posts the comments that are due at the week's newest event time, not the wall clock (rule 5).
// The last step, and sc.unseed, also ask for a Rovo search sync (sc.graphSync, src/graph/sync.ts) through
// onCausesChanged; with no graph connection that does nothing.
import type { CauseAI, IssueAction, Store } from '../contracts';
import { BRAND } from '../brand';
import { comparePayloads } from '../engine/replay';
import { ingestPayload } from '../ingest/ingestPayload';
import { inSeedScope } from '../jira/issues';
import { flushDueComments } from '../jobs/flushComments';
import { applyCreates, createsOf } from '../jobs/processRun';
import { kit } from '../kitAdapter';
import type { AppSettings, SettingsKvs } from '../settings';
import { rewriteKeys, SAMPLE_KEY_PREFIX, sampleWorkItems } from './rewriteKeys';
import { runUnseed, SEED_KEYS_KV, UNSEED_JOB } from './unseed';
import { loadWeek, sourceOf, type SampleWeek, type Week } from './weeks';

export const SEED_JOB = 'sc.seed';
/** Design 3.3: chunks of 25 keep one step well under the kit's 300 s step limit, even with AI on. */
export const SEED_CHUNK = 25;
export const SAMPLE_PROJECT_NAME = 'Shop (sample)';
const WORK_ITEM_TYPE = 'Task';

/** `lead`: the account id of the person who clicked, the sample project's lead. */
export interface SeedPayload { week: Week; lead: string }
export interface SeedState {
  keys: Record<string, string>;
  /** Newest event time ingested so far; the comment step uses it as "now". */
  newestAt: string | null;
  processed: number;
  duplicates: number;
}
export interface SeedKeys { week: Week; keys: Record<string, string> }

export interface SeedDeps {
  getStore(): Promise<Store>;
  getSettings(): Promise<AppSettings>;
  getCauseAi(settings: AppSettings): CauseAI;
  kv: SettingsKvs;
  loadWeek?: (week: Week) => SampleWeek | null;
  /** After the causes changed: marks comments due and starts a Rovo search sync (wiring). A failure never fails the job. */
  onCausesChanged?: () => Promise<void>;
}

async function causesChanged(deps: Pick<SeedDeps, 'onCausesChanged'>): Promise<void> {
  await deps.onCausesChanged?.().catch((e: unknown) => console.error('seed: graph sync request failed', e));
}

/** Week A has 243 builds, so 10 chunk steps. The last chunk step takes any remainder, so a bigger week still loads. */
function chunkSteps(load: (week: Week) => SampleWeek | null): number {
  const sizes = (['A', 'B'] as const).map((w) => load(w)?.payloads.length ?? 0);
  return Math.max(1, Math.ceil(Math.max(...sizes) / SEED_CHUNK));
}

function weekOrThrow(load: (week: Week) => SampleWeek | null, week: Week): SampleWeek {
  const data = load(week);
  if (!data) throw new Error(`seed: week ${week} is not bundled yet`);
  return data;
}

/**
 * Step 1. Loading the other week first removes it: "Load hold-out week" replaces Week A (design 7).
 * `leadAccountId` is the person who clicked, read in the resolver: a job step has no user (kit v0.2.0 ensureProject).
 */
export async function setUpSample(
  store: Store, data: SampleWeek, kv: SettingsKvs, leadAccountId: string,
): Promise<Record<string, string>> {
  const other = sourceOf(data.week === 'A' ? 'B' : 'A');
  // Checked first: removeSource also sweeps causes with no failures left (merged-away ones too), so calling it when
  // the other week is absent would change a loaded week and break "a second load is a no-op".
  if ((await store.runs({})).some((r) => r.source === other)) {
    await store.removeSource(other);
    await kit().removeAll(BRAND.seedTag);
  }
  const keys = await inSeedScope(true, async () => {
    await kit().ensureProject(SAMPLE_KEY_PREFIX, SAMPLE_PROJECT_NAME, 'software', leadAccountId);
    const out: Record<string, string> = {};
    for (const wi of sampleWorkItems(data.payloads)) {
      const created = await kit().ensureIssue(wi.externalKey, {
        projectKey: SAMPLE_KEY_PREFIX, issueType: WORK_ITEM_TYPE, summary: wi.summary,
      });
      // Branches need the key ("SHOP-7"), not the numeric id.
      out[wi.sampleKey] = created.key;
    }
    return out;
  });
  const record: SeedKeys = { week: data.week, keys };
  await kv.set(SEED_KEYS_KV, record);
  return keys;
}

/**
 * Steps 2 to N. A second load finds every run already stored, so it processes and files nothing. A retried step
 * (`retry`) processes its stored runs again, since the failed try may have stored a run without processing it.
 */
export async function ingestChunk(
  store: Store, data: SampleWeek, keys: Record<string, string>, from: number, to: number,
  ai: CauseAI, settings: AppSettings, opts: { retry?: boolean } = {},
): Promise<{ processed: number; duplicates: number; newestAt: string | null }> {
  const chunk = [...data.payloads].sort(comparePayloads).slice(from, to);
  const actions: IssueAction[] = [];
  let processed = 0;
  let duplicates = 0;
  let newestAt: string | null = null;
  for (const p of chunk) {
    const out = await ingestPayload(rewriteKeys(p, keys), data.source, { store, inline: { ai, retry: opts.retry } });
    if (out.status === 'processed') {
      processed += 1;
      actions.push(...out.result.actions);
    } else duplicates += 1;
    if (newestAt === null || Date.parse(p.startedAt) > Date.parse(newestAt)) newestAt = p.startedAt;
  }
  // Sample issues always go to the sample project, whatever the site's own setting says.
  await applyCreates(store, createsOf(actions), { ...settings, projectKey: SAMPLE_KEY_PREFIX }, { seeded: true });
  return { processed, duplicates, newestAt };
}

function later(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

export function registerSeedJobs(deps: SeedDeps): void {
  const load = deps.loadWeek ?? loadWeek;
  const chunks = chunkSteps(load);
  const chunkStep = (i: number) => ({
    name: `Loading sample builds, part ${i + 1} of ${chunks}`,
    async run(ctx: { payload: SeedPayload; state: SeedState | undefined; attempt: number; progress(m: string): Promise<void> }) {
      const state = ctx.state as SeedState;
      const data = weekOrThrow(load, ctx.payload.week);
      const from = i * SEED_CHUNK;
      const to = i === chunks - 1 ? data.payloads.length : from + SEED_CHUNK;
      if (from >= data.payloads.length) return state;
      await ctx.progress(`Reading sample builds ${from + 1} to ${Math.min(to, data.payloads.length)} of ${data.payloads.length}.`);
      const settings = await deps.getSettings();
      const out = await ingestChunk(await deps.getStore(), data, state.keys, from, to, deps.getCauseAi(settings), settings, {
        retry: ctx.attempt > 1,
      });
      return {
        ...state, newestAt: later(state.newestAt, out.newestAt),
        processed: state.processed + out.processed, duplicates: state.duplicates + out.duplicates,
      };
    },
  });

  kit().defineJob<SeedPayload, SeedState>(SEED_JOB, [
    {
      name: 'Making the sample project',
      async run(ctx) {
        // The kit shows only what a step reports, so each step names its work first; else the job box's top line
        // stays blank until the step ends.
        await ctx.progress('Making the sample project.');
        const data = weekOrThrow(load, ctx.payload.week);
        const keys = await setUpSample(await deps.getStore(), data, deps.kv, ctx.payload.lead);
        return { keys, newestAt: null, processed: 0, duplicates: 0 };
      },
    },
    ...Array.from({ length: chunks }, (_, i) => chunkStep(i)),
    {
      name: 'Posting comments',
      async run(ctx) {
        await ctx.progress('Posting comments on the sample issues.');
        const state = ctx.state as SeedState;
        if (state.newestAt !== null) await flushDueComments(await deps.getStore(), state.newestAt, { seeded: true });
        await causesChanged(deps);
        return state;
      },
    },
  ]);

  kit().defineJob<Record<string, never>, { removed: number; rows: number }>(UNSEED_JOB, [
    {
      name: 'Removing sample data',
      async run(ctx) {
        await ctx.progress('Removing sample data.');
        const out = await runUnseed(await deps.getStore(), deps.kv);
        // The next sync deletes the Documents of the removed causes (design 6.4).
        await causesChanged(deps);
        return out;
      },
    },
  ]);
}
