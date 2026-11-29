// The only module in src/jira that touches @forge/api. Everything else asks these functions, and tests
// replace them with setJiraRuntime().
import { asApp, route } from '@forge/api';

export interface JiraRuntime {
  /** The site's base URL, for example "https://example.atlassian.net" (no trailing slash). */
  baseUrl(): Promise<string>;
  /** The issue key ("SHOP-12") for a numeric issue id. */
  issueKeyOf(issueId: string): Promise<string>;
}

async function getJson(path: ReturnType<typeof route>, what: string): Promise<Record<string, unknown>> {
  const res = await asApp().requestJira(path, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`jira: ${what} failed with status ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

let cachedBase: string | null = null;

const forgeRuntime: JiraRuntime = {
  async baseUrl() {
    if (cachedBase !== null) return cachedBase;
    const info = await getJson(route`/rest/api/3/serverInfo`, 'serverInfo');
    if (typeof info.baseUrl !== 'string') throw new Error('jira: serverInfo had no baseUrl');
    cachedBase = info.baseUrl.replace(/\/+$/, '');
    return cachedBase;
  },
  async issueKeyOf(issueId) {
    const issue = await getJson(route`/rest/api/3/issue/${issueId}?fields=summary`, 'issue lookup');
    if (typeof issue.key !== 'string') throw new Error('jira: issue reply had no key');
    return issue.key;
  },
};

let runtime: JiraRuntime = forgeRuntime;

/** Tests install a fake; pass null to go back to the real Forge calls. */
export function setJiraRuntime(r: Partial<JiraRuntime> | null): void {
  runtime = r === null ? forgeRuntime : { ...forgeRuntime, ...r };
  cachedBase = null;
}

export function jiraBaseUrl(): Promise<string> {
  return runtime.baseUrl();
}

export function jiraIssueKeyOf(issueId: string): Promise<string> {
  return runtime.issueKeyOf(issueId);
}

export function issueUrl(base: string, key: string): string {
  return `${base.replace(/\/+$/, '')}/browse/${encodeURIComponent(key)}`;
}
