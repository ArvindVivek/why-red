// The lead's wiring (build-plan 4.1): binds the real Forge store, settings and secret to the handlers and to the
// app page's AppDeps. Each function is small and names the package that owns it. What a later package adds
// (seeding, rescore, the graph connection) stays absent here until it lands, and the page shows its themed
// "not ready" state for it.
import { asUser, route, webTrigger } from '@forge/api';
import type { CauseAI, Store } from './contracts';
import { jiraBaseUrl } from './jira/baseUrl';
import { ensureSecret, forgeSecretKvs, readSecret, rotateSecret } from './ingest/secret';
import type { AppDeps, OverviewCtx, SetupInput } from './resolvers/appResolver';
import { causeAiFor, loadSettings, saveSettings } from './settings';
import { sqlStore, type SqlStore } from './store/sqlStore';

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

async function setupInput(isAdmin: boolean): Promise<SetupInput> {
  const s = await loadSettings();
  // The secret is made on the first app-page load by an admin (design 9); others never trigger it.
  const secret = isAdmin ? await ensureSecret(forgeSecretKvs()) : await readSecret(forgeSecretKvs());
  return {
    isAdmin,
    webtriggerUrl: isAdmin ? await webTrigger.getUrl(INGEST_TRIGGER_KEY) : '',
    secret, projectKey: s.projectKey, issueTypeName: s.issueTypeName, aiMode: s.aiMode,
  };
}

async function overviewContext(): Promise<OverviewCtx> {
  const s = await loadSettings();
  return {
    jiraBase: await jiraBaseUrl(),
    // WP-F3 (graph connection) and WP-F8 (on-site eval) fill these in.
    connection: { connected: false, synced: 0, total: 0 },
    evals: { weekA: null, weekB: null },
    ai: { mode: s.aiMode, calls: 0, costUsd: 0 },
  };
}

export function appDeps(): Partial<AppDeps> {
  return {
    getStore: async (): Promise<Store> => getStore(),
    getCauseAi: async () => ((await loadSettings()).aiMode === 'ai' ? getCauseAi() : null),
    overviewContext,
    isAdmin: async () => isJiraAdmin(),
    setupInput,
    revealSecret: async () => ensureSecret(forgeSecretKvs()),
    rotateSecret: async () => rotateSecret(forgeSecretKvs()),
    saveSettings: async (s) => saveSettings({ projectKey: s.projectKey || null, issueTypeName: s.issueTypeName || 'Bug', aiMode: s.aiMode }),
  };
}
