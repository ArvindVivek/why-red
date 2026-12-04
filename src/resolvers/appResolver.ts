// The app page's resolver (WP-F6; contract in resolverContracts.ts). The view builders are pure functions of a
// Store, so they are tested without Forge. The resolver itself only wires them to injectable dependencies:
// anything that needs a package not built yet (store wiring, secrets, seeding, rescore) comes from AppDeps, and
// with nothing installed each function throws 'not_ready', which the page turns into a themed state.
import Resolver from '@forge/resolver';
import type { Request } from '@forge/resolver';
import type { Cause, CauseAI, ExtractedFailure, IngestPayload, RunRecord, Store } from '../contracts';
import type { CauseCard, CheckLogResult, Overview, SetupView } from '../resolverContracts';
import { BANNER_WINDOW_HOURS, LOG_TAIL_MAX_BYTES, OUTAGE_ISSUE_DAYS, extractFailures, perTestCount } from '../engine';
import { EVAL_ON_SITE_JOB } from '../jobs/evalOnSite';
import { kit, KitUserError } from '../kitAdapter';
import { KIND_COPY } from '../kindCopy';
import { SEED_JOB } from '../seed/seedJob';
import { UNSEED_JOB } from '../seed/unseed';

/** Shown when a non-admin calls an admin-only function (the page also disables those buttons). */
export const ADMIN_ONLY_MESSAGE = 'Only a Jira admin can do this.';

/** Jobs only an admin can start. Any admin may watch them (kit.getJob), not just the one who started it. */
export const ADMIN_JOB_TYPES: readonly string[] = [SEED_JOB, UNSEED_JOB, EVAL_ON_SITE_JOB];

/** The jobs the Sample data buttons start; the lock lets only one run at a time (src/seed/sampleJob.ts). */
export const SAMPLE_JOB_TYPES: readonly string[] = [SEED_JOB, UNSEED_JOB];

/** The caller's Atlassian account id, recorded as the job's owner so kit.getJob shows its state to them. */
function callerId(req: Request<unknown>): string | null {
  const id = (req.context as { accountId?: unknown } | undefined)?.accountId;
  return typeof id === 'string' && id !== '' ? id : null;
}

// ---- view builders (pure) ----

export interface OverviewCtx {
  /** Jira site base URL, for example https://acme.atlassian.net. */
  jiraBase: string;
  /** Newest event time. The banner window counts back from it, never from the wall clock. Defaults to the newest cause update. */
  asOf?: string;
  connection: Overview['connection'];
  /** Queued causes the graph refused (src/graph/sync.ts graphStatus); their card says the search sync failed. */
  searchErrorIds?: ReadonlySet<string>;
  evals: Overview['evals'];
  ai: Overview['ai'];
  /** Jira issue keys the viewer may open. A cause whose issue is not in it shows as a card with no Jira link. */
  visibleIssueKeys?: ReadonlySet<string>;
}

const HOUR_MS = 3_600_000;

function rank(a: Cause, b: Cause): number {
  return b.failureCount * b.repoCount - a.failureCount * a.repoCount || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
}

function bannerFrom(causes: Cause[], asOf: string | undefined): Overview['banner'] {
  const now = Date.parse(asOf ?? '');
  if (Number.isNaN(now)) return null;
  const live = causes
    .filter((c) => c.kind === 'outside_outage' && c.state !== 'fixed' && c.state !== 'quiet')
    .filter((c) => now - Date.parse(c.updatedAt) <= BANNER_WINDOW_HOURS * HOUR_MS)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  const c = live[0];
  if (!c) return null;
  const since = c.firstSeenAt.slice(11, 16);
  const filing = c.jiraKey ? '' : ` No Jira issue yet; we file one if it happens on ${OUTAGE_ISSUE_DAYS} separate days.`;
  return { causeId: c.id, text: `${KIND_COPY.outside_outage.label}: ${c.title} since ${since} UTC. Rerun later.${filing}`, simulated: c.simulated };
}

function sourceOf(runs: RunRecord[]): Overview['source'] {
  const sources = new Set(runs.map((r) => r.source));
  if (sources.has('live')) return 'live';
  if (sources.has('weekB')) return 'weekB';
  if (sources.has('weekA')) return 'weekA';
  return 'none';
}

export async function overviewFrom(store: Store, ctx: OverviewCtx): Promise<Overview> {
  const [stored, stale, runs, failures] = await Promise.all([
    store.causes(), store.causes({ staleGraph: true }), store.runs({}), store.failures({}),
  ]);
  // A cause merged into an older one stays as an empty row with no signatures (pipeline.ts). It is not a cause any
  // more, so it gets no card and no count, as in the eval (live 2026-12-04: "8 causes", two at 0 failures).
  const causes = stored.filter((c) => c.signatureHashes.length > 0);
  const staleIds = new Set(stale.map((c) => c.id));
  const ranked = [...causes].sort(rank);
  const jiraBase = ctx.jiraBase.replace(/\/+$/, '');
  const asOf = ctx.asOf ?? causes.map((c) => c.updatedAt).sort().at(-1);

  const cards: CauseCard[] = await Promise.all(ranked.map(async (c): Promise<CauseCard> => {
    const own = await store.failures({ causeId: c.id });
    const joins = await Promise.all(c.joins.map(async (j) => {
      const sample = (await store.failures({ signatureHash: j.signatureHash }))[0];
      return { signatureHash: j.signatureHash, errorLine: sample?.errorLine ?? '', joinedBy: j.joinedBy, reason: j.reason };
    }));
    const synced = ctx.connection.connected && !staleIds.has(c.id);
    const copy = KIND_COPY[c.kind];
    return {
      id: c.id, title: c.title, titleSource: c.titleSource, kind: c.kind, kindLabel: copy.label, kindMeaning: copy.meaning,
      kindEvidence: c.kindEvidence, failureCount: c.failureCount, repoCount: c.repoCount, dayCount: c.dayCount,
      jira: c.jiraKey && (!ctx.visibleIssueKeys || ctx.visibleIssueKeys.has(c.jiraKey))
        ? { key: c.jiraKey, url: `${jiraBase}/browse/${c.jiraKey}` }
        : c.kind === 'outside_outage' ? { banner: true } : { cardOnly: true },
      search: synced ? 'synced' : ctx.connection.connected && ctx.searchErrorIds?.has(c.id) ? 'error' : 'waiting', searchVersion: synced ? c.version : 0,
      joins, runTileIds: [...new Set(own.map((f) => f.runId))].sort(), simulated: c.simulated,
    };
  }));

  const issues = causes.filter((c) => c.jiraKey).length;
  const banners = causes.filter((c) => !c.jiraKey && c.kind === 'outside_outage').length;
  return {
    counts: {
      redBuilds: runs.filter((r) => r.status === 'failed').length, causes: causes.length, issues, banners,
      perTest: perTestCount(runs, failures),
    },
    banner: bannerFrom(causes, asOf),
    causes: cards,
    connection: ctx.connection, evals: ctx.evals, ai: ctx.ai,
    hasSampleData: runs.some((r) => r.source !== 'live'),
    source: sourceOf(runs),
  };
}

const PASTE_TOO_BIG = 'That log is over 64 KB. Paste the last part of it, where the error is.';
const PASTE_EMPTY = 'Paste a failed build log first.';
const PASTE_NO_ERROR = 'We could not find an error line in that log.';

function emptyCheck(note: string): CheckLogResult {
  return { errorLine: '', patternClass: 'other', signatureHash: '', match: null, aiTitle: null, note };
}

/** A pasted log goes through the same extraction as a real run, then only reads the store: nothing is written. */
export async function checkLogFrom(text: string, store: Store, ai: CauseAI | null): Promise<CheckLogResult> {
  if (text.trim() === '') return emptyCheck(PASTE_EMPTY);
  if (new TextEncoder().encode(text).length > LOG_TAIL_MAX_BYTES) return emptyCheck(PASTE_TOO_BIG);
  const payload: IngestPayload = {
    ci: 'other', repo: 'pasted-log', branch: 'pasted', defaultBranch: 'main', sha: '0000000', job: 'pasted',
    attempt: 1, runId: 'pasted', runUrl: '', status: 'failed', startedAt: '1970-01-01T00:00:00.000Z', logTail: text,
  };
  const first: ExtractedFailure | undefined = extractFailures(payload)[0];
  if (!first) return emptyCheck(PASTE_NO_ERROR);
  const cause = await store.causeBySignature(first.signatureHash);
  let aiTitle: string | null = null;
  if (!cause && ai) {
    const named = await ai.nameCause({
      errorLine: first.errorLine, frames: first.frames, excerpts: [first.excerpt], patternClass: first.patternClass,
      kind: 'unsure', repoCount: 1,
    });
    aiTitle = named.source === 'ai' ? named.title : null;
  }
  return {
    errorLine: first.errorLine, patternClass: first.patternClass, signatureHash: first.signatureHash,
    match: cause ? { causeId: cause.id, title: cause.title } : null, aiTitle,
    note: cause ? 'This error matches a cause we already track.' : 'New cause. Nothing was written to Jira.',
  };
}

export interface SetupInput {
  /** `secret` is read for an admin only; a non-admin's input carries just `hasSecret`. */
  isAdmin: boolean; webtriggerUrl: string; secret: string | null; hasSecret: boolean;
  projectKey: string | null; issueTypeName: string | null; aiMode: 'ai' | 'rules';
}

export function maskSecret(secret: string | null): string {
  return secret ? '•'.repeat(12) : '';
}

/**
 * Only an admin sees the CI address and the masked secret; everyone else gets empty strings and only whether a secret
 * is set. Anyone holding the secret could post fake CI results, so its value never reaches a non-admin.
 */
export function setupFrom(i: SetupInput): SetupView {
  return {
    isAdmin: i.isAdmin,
    webtriggerUrl: i.isAdmin ? i.webtriggerUrl : '',
    secretMasked: i.isAdmin ? maskSecret(i.secret) : '',
    hasSecret: i.isAdmin ? i.secret !== null : i.hasSecret,
    projectKey: i.projectKey, issueTypeName: i.issueTypeName, aiMode: i.aiMode,
  };
}

// ---- the resolver (wired to injectable dependencies) ----

export interface AppDeps {
  getStore(): Promise<Store>;
  /** Null when AI is off; the paste box then shows no AI title. */
  getCauseAi(): Promise<CauseAI | null>;
  overviewContext(): Promise<OverviewCtx>;
  isAdmin(context: unknown): Promise<boolean>;
  /** The subset of `keys` the calling user can open in Jira. */
  visibleIssueKeys(keys: string[]): Promise<Set<string>>;
  setupInput(isAdmin: boolean): Promise<SetupInput>;
  revealSecret(): Promise<string>;
  /** Returns the new secret; only its masked form leaves the resolver. */
  rotateSecret(): Promise<string>;
  saveSettings(s: { projectKey: string; issueTypeName: string; aiMode: 'ai' | 'rules' }): Promise<void>;
  sendTestPost(): Promise<{ ok: boolean; message: string }>;
  /** `owner` is the caller's account id, passed to the kit's enqueue (null when the context has none). */
  startSeed(week: 'A' | 'B', owner: string | null): Promise<{ jobId: string }>;
  removeSample(owner: string | null): Promise<{ jobId: string }>;
  sendOneMore(): Promise<{ ok: boolean; message: string }>;
  rescore(week: 'A' | 'B', owner: string | null): Promise<{ jobId: string } | { allowed: false }>;
}

let installed: Partial<AppDeps> | null = null;

/** The lead's wiring calls this once at module load; tests call it with fakes and reset it with null. */
export function setAppDeps(deps: Partial<AppDeps> | null): void {
  installed = deps;
}

function dep<K extends keyof AppDeps>(deps: Partial<AppDeps>, name: K): AppDeps[K] {
  const fn = deps[name];
  if (!fn) throw new Error('not_ready');
  return fn;
}

type Weekly = { week?: unknown };
const asWeek = (p: Weekly): 'A' | 'B' => (p.week === 'B' ? 'B' : 'A');
const TOO_LONG_TEXT = 1_000_000; // pasted text beyond this is refused before it is even encoded

export function createAppResolver(deps: () => Partial<AppDeps> = () => installed ?? {}): Resolver {
  const resolver = new Resolver();
  const admin = async (req: Request<unknown>): Promise<boolean> => dep(deps(), 'isAdmin')(req.context);
  const adminOnly = async (req: Request<unknown>): Promise<void> => {
    if (!(await admin(req))) throw new KitUserError(ADMIN_ONLY_MESSAGE);
  };

  resolver.define('getOverview', async () => {
    const d = deps();
    const store = await dep(d, 'getStore')();
    const ctx = await dep(d, 'overviewContext')();
    // Only issues the caller can open are linked; the card itself is site CI data every page viewer sees.
    const keys = [...new Set((await store.causes()).map((c) => c.jiraKey).filter((k): k is string => k !== null))];
    const visibleIssueKeys = await dep(d, 'visibleIssueKeys')(keys);
    return overviewFrom(store, { ...ctx, visibleIssueKeys });
  });
  resolver.define('checkLog', async (req: Request<{ text?: unknown }>) => {
    const d = deps();
    const text = typeof req.payload.text === 'string' ? req.payload.text : '';
    if (text.length > TOO_LONG_TEXT) return emptyCheck(PASTE_TOO_BIG);
    return checkLogFrom(text, await dep(d, 'getStore')(), await dep(d, 'getCauseAi')());
  });
  resolver.define('getSetup', async (req: Request<unknown>) => {
    const isAdmin = await admin(req);
    return setupFrom(await dep(deps(), 'setupInput')(isAdmin));
  });
  resolver.define('revealSecret', async (req: Request<unknown>) => {
    await adminOnly(req);
    return { secret: await dep(deps(), 'revealSecret')() };
  });
  resolver.define('rotateSecret', async (req: Request<unknown>) => {
    await adminOnly(req);
    return { secretMasked: maskSecret(await dep(deps(), 'rotateSecret')()) };
  });
  resolver.define('saveSettings', async (req: Request<{ projectKey?: unknown; issueTypeName?: unknown; aiMode?: unknown }>) => {
    await adminOnly(req);
    const p = req.payload;
    await dep(deps(), 'saveSettings')({
      projectKey: typeof p.projectKey === 'string' ? p.projectKey.trim().toUpperCase() : '',
      issueTypeName: typeof p.issueTypeName === 'string' ? p.issueTypeName.trim() : '',
      aiMode: p.aiMode === 'rules' ? 'rules' : 'ai',
    });
    return setupFrom(await dep(deps(), 'setupInput')(true));
  });
  // Each of these writes site data, files or deletes Jira issues, or spends AI, so only an admin may call them.
  resolver.define('sendTestPost', async (req: Request<unknown>) => {
    await adminOnly(req);
    return dep(deps(), 'sendTestPost')();
  });
  resolver.define('startSeed', async (req: Request<Weekly>) => {
    await adminOnly(req);
    return dep(deps(), 'startSeed')(asWeek(req.payload), callerId(req));
  });
  resolver.define('removeSample', async (req: Request<unknown>) => {
    await adminOnly(req);
    return dep(deps(), 'removeSample')(callerId(req));
  });
  // Kit C21: the page lost its job id on a reload; this finds the caller's own running Load or Remove again.
  // The owner is only ever the caller's context id, never a value from the page. Forge turns a null result into {},
  // so "none" travels as { jobId: null }.
  resolver.define('activeSampleJob', async (req: Request<unknown>) => {
    const owner = callerId(req);
    if (!owner) return { jobId: null };
    for (const type of SAMPLE_JOB_TYPES) {
      const found = await kit().findActiveJob(type, owner);
      // The kind names the page's progress bar ("Loading" or "Removing") after a reload.
      if (found) return { jobId: found.jobId, kind: type === UNSEED_JOB ? 'remove' : 'load' };
    }
    return { jobId: null };
  });
  resolver.define('sendOneMore', async (req: Request<unknown>) => {
    await adminOnly(req);
    return dep(deps(), 'sendOneMore')();
  });
  resolver.define('rescore', async (req: Request<Weekly>) => {
    await adminOnly(req);
    return dep(deps(), 'rescore')(asWeek(req.payload), callerId(req));
  });

  try {
    kit().registerKitResolvers(resolver, {
      // The app's one admin rule (Jira ADMINISTER) also guards the kit's AI switch.
      isAdmin: (req) => dep(deps(), 'isAdmin')(req.context),
      // Another admin may watch an admin-only job; everyone else gets the kit's progress-only view.
      canViewJob: async (req, job) => ADMIN_JOB_TYPES.includes(job.type) && dep(deps(), 'isAdmin')(req.context),
    });
  } catch (e) {
    // Before the Dec 1 kit sync (and in tests) the kit is absent: the page then has no job progress.
    console.warn('[appResolver] kit resolvers not registered:', e instanceof Error ? e.message : e);
  }
  return resolver;
}

/** The Forge handler (manifest `resolver.function`). */
export const appResolver = createAppResolver().getDefinitions();
