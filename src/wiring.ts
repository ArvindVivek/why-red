// The lead's wiring (build-plan 4.1): binds the real Forge store, settings and secret to the handlers and to the
// app page's AppDeps. Each function is small and names the package that owns it. What a later package adds
// (seeding, rescore, the graph connection) stays absent here until it lands, and the page shows its themed
// "not ready" state for it. Seeding, "Send one more failure" and rescore landed with WP-F8; the graph
// connection and Rovo search sync with WP-F3.
import { asApp, assumeTrustedRoute, asUser, getAppContext, route, webTrigger } from '@forge/api';
import { graph } from '@forge/teamwork-graph';
import type { CauseAI, Store } from './contracts';
import type { EvalView } from './resolverContracts';
import { toEvalView, type EvalScore } from './eval/score';
import type { ConnectorDeps } from './graph/connector';
import { openProjects, type JiraGet } from './graph/openProjects';
import { graphStatus, requestGraphSync, type GraphClient, type GraphSyncDeps } from './graph/sync';
import { jiraBaseUrl } from './jira/baseUrl';
import { ensureSecret, forgeSecretKvs, readSecret, rotateSecret } from './ingest/secret';
import { EVAL_ON_SITE_JOB, evalIdemKey, evalSetId, onSiteEval } from './jobs/evalOnSite';
import { markCommentsDue } from './jobs/flushComments';
import { kit } from './kitAdapter';
import type { AppDeps, OverviewCtx, SetupInput } from './resolvers/appResolver';
import { sendOneMore } from './seed/oneMore';
import { startSampleJob, type SampleJobDeps } from './seed/sampleJob';
import { SEED_JOB, type SeedPayload } from './seed/seedJob';
import { seedGeneration, UNSEED_JOB, unseedIdemKey } from './seed/unseed';
import { loadWeek, type Week } from './seed/weeks';
import { causeAiFor, forgeSettingsKvs, loadSettings, saveSettings } from './settings';
import { sqlStore, type SqlStore } from './store/sqlStore';
import weekARules from '../eval/results/weekA.rules.json';
import weekBRules from '../eval/results/weekB.rules.json';

/** Manifest `webtrigger` key for ingest (design 3.1). */
export const INGEST_TRIGGER_KEY = 'ingest';

let store: SqlStore | null = null;
export async function getStore(): Promise<SqlStore> {
  store ??= sqlStore();
  return store;
}

export async function getCauseAi(): Promise<CauseAI> {
  return causeAiFor(await loadSettings());
}

/** Design 9: settings and secret reveals need Jira admin, checked as the user. */
export async function isJiraAdmin(): Promise<boolean> {
  const res = await asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return false;
  const body = (await res.json()) as { permissions?: { ADMINISTER?: { havePermission?: boolean } } };
  return body.permissions?.ADMINISTER?.havePermission === true;
}

/** Asks Jira as the caller, one key at a time, so a key the caller cannot see (or a deleted issue) just drops out. */
async function visibleIssueKeys(keys: string[]): Promise<Set<string>> {
  const seen = await Promise.all(keys.map(async (key) => {
    const res = await asUser().requestJira(route`/rest/api/3/issue/${key}?fields=none`, { headers: { Accept: 'application/json' } });
    return res.ok ? key : null;
  }));
  return new Set(seen.filter((k): k is string => k !== null));
}

async function setupInput(isAdmin: boolean): Promise<SetupInput> {
  const s = await loadSettings();
  const base = { projectKey: s.projectKey, issueTypeName: s.issueTypeName, aiMode: s.aiMode };
  if (!isAdmin) {
    // A non-admin learns only whether a secret is set; the value and the CI address stay here (design 9).
    return { ...base, isAdmin, webtriggerUrl: '', secret: null, hasSecret: (await readSecret(forgeSecretKvs())) !== null };
  }
  // The secret is made on the first app-page load by an admin (design 9); others never trigger it.
  const secret = await ensureSecret(forgeSecretKvs());
  return { ...base, isAdmin, webtriggerUrl: await webTrigger.getUrl(INGEST_TRIGGER_KEY), secret, hasSecret: true };
}

/** The committed `npm run eval` result for a week, shown until this site scores that week itself. */
function bundled(result: unknown): EvalView {
  const r = result as EvalScore & { rulesHash: string; frozen: boolean; ranAt: string };
  return toEvalView(r, { rulesHash: r.rulesHash, frozen: r.frozen, ranAt: r.ranAt, onSite: false });
}

/** The Why Red app page, `${jiraBase}/jira/apps/<appId>/<environmentId>`: a Document's link for a cause with no issue. */
export function appPageUrl(jiraBase: string): string {
  const ctx = getAppContext();
  return `${jiraBase.replace(/\/+$/, '')}/jira/apps/${ctx.appAri.appId}/${ctx.environmentAri.environmentId}`;
}

/** sc.graphSync's real dependencies (design 6.4): the Forge store and KVS, and the Teamwork Graph client. */
export function graphSyncDeps(): GraphSyncDeps {
  return {
    getStore, kv: forgeSettingsKvs(), graph: async (): Promise<GraphClient> => graph as unknown as GraphClient,
    jiraBase: jiraBaseUrl, appPageUrl, openProjects: openProjectsAsApp,
  };
}

/** The projects among these proven open to everyone, asked as the app; also the hourly sweep's re-check. */
export async function openProjectsAsApp(keys: string[]): Promise<Set<string>> {
  return openProjects(jiraGetAsApp, keys);
}

/** A Jira GET as the app, for the project checks in src/graph/openProjects.ts (manage:jira-configuration). */
const jiraGetAsApp: JiraGet = async (path) => {
  // openProjects.ts builds every path from fixed text and encodeURIComponent'd keys and ids.
  const res = await asApp().requestJira(assumeTrustedRoute(path), { headers: { Accept: 'application/json' } });
  return res.ok ? { ok: true, body: await res.json() } : { ok: false, status: res.status };
};

/** graph:connector datasource.onConnectionChange (design 6.2). */
export function connectorDeps(): ConnectorDeps {
  const kv = forgeSettingsKvs();
  return { kv, getStore, startBackfill: async (connectionId) => requestGraphSync(kv, { backfill: true, connectionId }) };
}

/**
 * Jobs call this after their causes changed: it lets the next scheduled comment flush run (markCommentsDue), and
 * asks for a Rovo search sync, which does nothing with no graph connection. A failed mark never stops the sync.
 */
export async function onCausesChanged(): Promise<void> {
  const kv = forgeSettingsKvs();
  await markCommentsDue(kv).catch((e: unknown) => console.error('could not mark comments due', e));
  await requestGraphSync(kv);
}

async function overviewContext(): Promise<OverviewCtx> {
  const s = await loadSettings();
  const search = await graphStatus(await getStore(), forgeSettingsKvs());
  return {
    jiraBase: await jiraBaseUrl(),
    connection: search.connection,
    searchErrorIds: search.errorIds,
    // Week B's bundled result was scored once with the frozen rules (seed/FROZEN.json), after its truth was committed.
    evals: { weekA: (await onSiteEval('A')) ?? bundled(weekARules), weekB: (await onSiteEval('B')) ?? bundled(weekBRules) },
    ai: { mode: s.aiMode, calls: 0, costUsd: 0 },
  };
}

/** Design 3.3: `seed:{week}:{installId}`, plus the removal count so a load after "Remove sample data" runs again. */
async function seedIdemKey(week: Week): Promise<string> {
  const gen = await seedGeneration(forgeSettingsKvs());
  return `seed:${week}:${kit().getInstallId()}${gen > 0 ? `:${gen}` : ''}`;
}

/**
 * A double click while the job runs gets the same job back. Since kit v0.2.0 a finished or failed job's key is
 * retired, so a load after a failure starts again (a load of a week already stored is a no-op).
 */
async function startSeed(week: Week, owner: string | null): Promise<{ jobId: string }> {
  if (!loadWeek(week)) throw new Error(`seed: week ${week} is not bundled yet`);
  // The sample project's lead; a job step has no user, so it travels in the payload.
  if (!owner) throw new Error('seed: no account id in the resolver context');
  const payload: SeedPayload = { week, lead: owner };
  return startSampleJob(sampleJobDeps(), async () => kit().enqueue(SEED_JOB, payload, await seedIdemKey(week), { owner }));
}

function sampleJobDeps(): SampleJobDeps {
  return { kv: forgeSettingsKvs(), status: async (id) => (await kit().getJob(id)).status };
}

async function removeSample(owner: string | null): Promise<{ jobId: string }> {
  return startSampleJob(sampleJobDeps(), async () =>
    kit().enqueue(UNSEED_JOB, {}, await unseedIdemKey(forgeSettingsKvs()), { owner }));
}

/** The kit's canRerun allows one score per week per site per UTC day (its v0.1.0 default), as design 3.3 asks. */
async function rescore(week: Week, owner: string | null): Promise<{ jobId: string } | { allowed: false }> {
  if (!loadWeek(week) || !(await kit().canRerun(evalSetId(week)))) return { allowed: false };
  return kit().enqueue(EVAL_ON_SITE_JOB, { week }, evalIdemKey(week, Date.now()), { owner });
}

export function appDeps(): Partial<AppDeps> {
  return {
    getStore: async (): Promise<Store> => getStore(),
    getCauseAi: async () => ((await loadSettings()).aiMode === 'ai' ? getCauseAi() : null),
    overviewContext,
    isAdmin: async () => isJiraAdmin(),
    visibleIssueKeys,
    setupInput,
    revealSecret: async () => ensureSecret(forgeSecretKvs()),
    rotateSecret: async () => rotateSecret(forgeSecretKvs()),
    saveSettings: async (s) => saveSettings({ projectKey: s.projectKey || null, issueTypeName: s.issueTypeName || 'Bug', aiMode: s.aiMode }),
    startSeed,
    removeSample,
    sendOneMore: async () => sendOneMore({ getStore, kv: forgeSettingsKvs() }),
    rescore,
  };
}
