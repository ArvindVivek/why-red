// The work item sidebar's resolver (WP-F5; design 1.1, 6.7 and 9; contract VerdictView in resolverContracts.ts).
// The view is built from stored rows only: the stored verdict of the work item's latest run, its causes and the
// evidence run. AI never decides anything here. The Rovo action (src/rovo/whyRed.ts) calls the same
// verdictViewFor(), so the two always say the same words.
import { asUser, route } from '@forge/api';
import Resolver from '@forge/resolver';
import type { Request } from '@forge/resolver';
import type { Cause, FailureRecord, RunRecord, Store, Verdict } from '../contracts';
import type { VerdictView } from '../resolverContracts';
import { verdictFor } from '../engine';
import { prOpenedFromGraph } from '../graph/prOpened';
import { issueUrl, jiraBaseUrl } from '../jira/baseUrl';
import { KIND_COPY } from '../kindCopy';
import { sqlStore, type SqlStore } from '../store/sqlStore';

/** A Jira work item key such as SHOP-142 (the same shape workItemKeyOf finds). */
export const ISSUE_KEY = /^[A-Z][A-Z0-9]+-\d+$/;

/** Design 6.7: a graph read that takes longer than this is dropped and the stored verdict stands. */
export const GRAPH_READ_TIMEOUT_MS = 2_000;

/** The headline and lozenge words for each verdict (design 1.1). */
export const HEADLINES: Readonly<Record<Verdict['verdict'], string>> = {
  not_yours: 'Not your change',
  possibly_yours: 'Possibly yours',
  passing: 'Passing',
};

export interface VerdictDeps {
  getStore(): Promise<Store>;
  /** Design 9: true only when the calling user can open the work item (an asUser GET of the issue). */
  canBrowse(issueKey: string): Promise<boolean>;
  /** The subset of `keys` the calling user can open; a cause's Jira link shows only for those. */
  visibleIssueKeys(keys: string[]): Promise<Set<string>>;
  /** Jira site base URL, for example https://acme.atlassian.net. */
  jiraBase(): Promise<string>;
  /** Design 6.7: the PR's created time from the Teamwork Graph, or null. Defaults to the WP-00 stub. */
  prOpenedFromGraph(issueKey: string, branch: string, prNumber: number): Promise<string | null>;
}

export type VerdictResult = { kind: 'denied' } | { kind: 'view'; view: VerdictView };

const NONE: VerdictView = { state: 'none' };

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Resolves to the value, or null on a throw or after `ms`; the caller then keeps what it had. */
async function within<T>(ms: number, work: () => Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ms); });
  try {
    return await Promise.race([work().catch((e: unknown) => {
      console.error('[verdict] graph read failed', e);
      return null;
    }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

interface World { runs: RunRecord[]; failuresByRun: Map<string, FailureRecord[]>; causes: Cause[]; causeBySignature: Map<string, Cause> }

async function loadWorld(store: Store): Promise<World> {
  const [runs, failures, causes] = await Promise.all([store.runs({}), store.failures({}), store.causes()]);
  const failuresByRun = new Map<string, FailureRecord[]>();
  for (const f of failures) failuresByRun.set(f.runId, [...(failuresByRun.get(f.runId) ?? []), f]);
  // A merged cause stays as an empty row with no signatures (pipeline.ts); it maps no signature.
  const causeBySignature = new Map(causes.flatMap((c) => c.signatureHashes.map((h) => [h, c] as const)));
  return { runs, failuresByRun, causes, causeBySignature };
}

/**
 * Design 6.7: when the checked run has a PR number but no PR-open time, ask the graph once. A found time is stored
 * and the verdict recomputed from stored rows before any view is built, so the panel never swaps verdicts. Any
 * failure, empty answer or timeout leaves the stored verdict as it was.
 */
async function withGraphPrTime(
  store: Store, deps: VerdictDeps, issueKey: string, stored: Verdict, world: World,
): Promise<{ verdict: Verdict; world: World }> {
  const run = world.runs.find((r) => r.id === stored.runId);
  if (!run || run.prNumber == null || run.prOpenedAt) return { verdict: stored, world };
  const prNumber = run.prNumber;
  const openedAt = await within(GRAPH_READ_TIMEOUT_MS, () => deps.prOpenedFromGraph(issueKey, run.branch, prNumber));
  if (!openedAt || Number.isNaN(Date.parse(openedAt))) return { verdict: stored, world };
  await store.setPrOpenedAt(run.repo, prNumber, openedAt);
  const fresh = await loadWorld(store);
  const r = fresh.runs.find((x) => x.id === run.id) ?? { ...run, prOpenedAt: openedAt };
  const verdict = verdictFor(r, fresh.runs, fresh.failuresByRun, fresh.causeBySignature);
  await store.putVerdict(verdict);
  return { verdict, world: fresh };
}

/** One cause's own evidence line: the verdict rule run on R's failures with this cause's signatures only. */
function causeEvidence(run: RunRecord, cause: Cause, world: World): string {
  const own = new Set(cause.signatureHashes);
  const failuresByRun = new Map(world.failuresByRun);
  failuresByRun.set(run.id, (world.failuresByRun.get(run.id) ?? []).filter((f) => own.has(f.signatureHash)));
  return verdictFor(run, world.runs, failuresByRun, world.causeBySignature).evidenceText;
}

/** Builds the panel view from a stored verdict (pure apart from the deps it is given). */
export function viewFrom(
  verdict: Verdict, world: World, ctx: { jiraBase: string; visibleIssueKeys: ReadonlySet<string> },
): VerdictView {
  const run = world.runs.find((r) => r.id === verdict.runId);
  const evidenceRun = verdict.evidenceRunId ? world.runs.find((r) => r.id === verdict.evidenceRunId) : undefined;
  const byId = new Map(world.causes.map((c) => [c.id, c]));
  const causes = verdict.causeIds.flatMap((id) => byId.get(id) ?? []).sort((a, b) => cmp(a.id, b.id));
  const many = causes.length > 1;
  return {
    state: 'ready',
    verdict: verdict.verdict,
    headline: HEADLINES[verdict.verdict],
    evidenceText: verdict.evidenceText,
    // The run number in the evidence line links to that CI run; "passing" names the checked run itself.
    evidenceRunUrl: (evidenceRun ?? (verdict.verdict === 'passing' ? run : undefined))?.runUrl || null,
    causes: causes.map((c) => {
      const visible = c.jiraKey !== null && ctx.visibleIssueKeys.has(c.jiraKey);
      return {
        title: c.title,
        kindLabel: KIND_COPY[c.kind].label,
        kindMeaning: KIND_COPY[c.kind].meaning,
        jiraKey: visible ? c.jiraKey : null,
        jiraUrl: visible && c.jiraKey ? issueUrl(ctx.jiraBase, c.jiraKey) : null,
        evidenceText: many && run ? causeEvidence(run, c, world) : verdict.evidenceText,
      };
    }),
    nextStep: verdict.nextStep,
    checkedRunId: run?.runId ?? verdict.runId,
    checkedAt: verdict.computedAt,
  };
}

/**
 * The sidebar and the Rovo action both answer with this. A user who cannot open the work item gets 'denied' and
 * nothing else: no verdict, no runs, not even whether builds exist.
 */
export async function verdictViewFor(issueKey: string, deps: VerdictDeps): Promise<VerdictResult> {
  if (!ISSUE_KEY.test(issueKey)) return { kind: 'denied' };
  if (!(await deps.canBrowse(issueKey))) return { kind: 'denied' };
  const store = await deps.getStore();
  const stored = await store.latestVerdict(issueKey);
  if (!stored) return { kind: 'view', view: NONE };
  const { verdict, world } = await withGraphPrTime(store, deps, issueKey, stored, await loadWorld(store));
  const keys = [...new Set(verdict.causeIds.flatMap((id) => world.causes.find((c) => c.id === id)?.jiraKey ?? []))];
  const [jiraBase, visibleIssueKeys] = await Promise.all([
    keys.length > 0 ? deps.jiraBase() : Promise.resolve(''),
    keys.length > 0 ? deps.visibleIssueKeys(keys) : Promise.resolve(new Set<string>()),
  ]);
  return { kind: 'view', view: viewFrom(verdict, world, { jiraBase, visibleIssueKeys }) };
}

/** The issue key from a Forge context: `extension.issue.key` (SC2), with older shapes as fallbacks. */
export function issueKeyFromContext(context: unknown): string | null {
  type Loose = Record<string, unknown> | undefined;
  const c = context as Loose;
  const ext = c?.extension as Loose;
  const candidates = [(ext?.issue as Loose)?.key, ((c?.jira as Loose)?.issueKey), c?.issueKey];
  const key = candidates.find((v): v is string => typeof v === 'string' && v !== '');
  return key ? key.trim().toUpperCase() : null;
}

// ---- Forge wiring ----

let store: SqlStore | null = null;

async function canBrowseAsUser(issueKey: string): Promise<boolean> {
  const res = await asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=none`, {
    headers: { Accept: 'application/json' },
  });
  return res.ok;
}

/** The real dependencies: Forge SQL, Jira as the calling user, and the WP-00 graph stub. */
export const forgeVerdictDeps: VerdictDeps = {
  getStore: async () => (store ??= sqlStore()),
  canBrowse: canBrowseAsUser,
  visibleIssueKeys: async (keys) => {
    const seen = await Promise.all(keys.map(async (k) => ((await canBrowseAsUser(k)) ? k : null)));
    return new Set(seen.filter((k): k is string => k !== null));
  },
  jiraBase: jiraBaseUrl,
  prOpenedFromGraph,
};

let installed: Partial<VerdictDeps> | null = null;

/** Tests install fakes here and reset with null; anything not given uses the Forge default. */
export function setVerdictDeps(deps: Partial<VerdictDeps> | null): void {
  installed = deps;
}

export function currentVerdictDeps(): VerdictDeps {
  return { ...forgeVerdictDeps, ...(installed ?? {}) };
}

export function createVerdictResolver(deps: () => VerdictDeps = currentVerdictDeps): Resolver {
  const resolver = new Resolver();
  // getVerdict({ issueKey }): VerdictView. The key from Jira's context wins over the payload, so a panel can only
  // ask about the work item it sits on; the browse check runs either way. Errors reach the panel as a rejected
  // invoke, which it shows as its themed error state; the details stay in the console.
  resolver.define('getVerdict', async (req: Request<{ issueKey?: unknown }>) => {
    const fromPayload = typeof req.payload?.issueKey === 'string' ? req.payload.issueKey.trim().toUpperCase() : null;
    const issueKey = issueKeyFromContext(req.context) ?? fromPayload;
    if (!issueKey) return NONE;
    try {
      const result = await verdictViewFor(issueKey, deps());
      return result.kind === 'view' ? result.view : NONE;
    } catch (e) {
      console.error('[verdict] getVerdict failed', issueKey, e);
      // Forge passes only the message to the panel, so the cause stays server-side.
      throw new Error('verdict_unavailable', { cause: e });
    }
  });
  return resolver;
}

/** The Forge handler (manifest `jira:issueContext` resolver.function). */
export const verdictResolver = createVerdictResolver().getDefinitions();
