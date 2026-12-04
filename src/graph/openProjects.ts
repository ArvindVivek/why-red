// Which Jira projects are open to everyone on the site, so a cause Document (src/graph/documents.ts) may name their
// issues. A Document is readable by every site user (ATLASSIAN_WORKSPACE, and the connector does not copy Jira
// permissions), so a project counts as open only when all of this is proven, read as the app:
//   1. its permission scheme grants "Browse projects" to anyone, or to any logged-in user (an application role with
//      no role named), and
//   2. it has no issue security scheme, which could hide single issues even in an open project.
// Any failed or unexpected answer means "not open": the Document then leaves the keys and the error line out.
// Pure apart from `get`, so tests pin every answer shape. Jira REST calls are not metered like Forge SQL.

/** GET a Jira REST path as the app: the parsed body, or the HTTP status when the call did not succeed. */
export type JiraGet = (path: string) => Promise<{ ok: true; body: unknown } | { ok: false; status: number }>;

interface Holder { type?: unknown; parameter?: unknown }
interface Grant { permission?: unknown; holder?: Holder }

function grantsEveryone(g: Grant): boolean {
  if (g.permission !== 'BROWSE_PROJECTS' || !g.holder) return false;
  const { type, parameter } = g.holder;
  return type === 'anyone' || (type === 'applicationRole' && (parameter === undefined || parameter === null || parameter === ''));
}

async function isOpen(get: JiraGet, projectKey: string): Promise<boolean> {
  const key = encodeURIComponent(projectKey);
  const scheme = await get(`/rest/api/3/project/${key}/permissionscheme`);
  const id = scheme.ok ? (scheme.body as { id?: unknown }).id : undefined;
  if (typeof id !== 'number' && typeof id !== 'string') return false;
  const grants = await get(`/rest/api/3/permissionscheme/${encodeURIComponent(String(id))}/permission`);
  const list = grants.ok ? (grants.body as { permissions?: unknown }).permissions : undefined;
  if (!Array.isArray(list) || !list.some((g) => grantsEveryone(g as Grant))) return false;
  // The project exists (step 1 answered), so a 404 here means it has no issue security scheme. A team-managed
  // project always has one; with no levels (live SHOP, 2026-12-04: `"levels":[]`) no issue can be given a level, so
  // nothing is hidden. Any level, or an answer without a levels list, means not open. The hourly sweep re-checks.
  const security = await get(`/rest/api/3/project/${key}/issuesecuritylevelscheme`);
  if (!security.ok) return security.status === 404;
  const levels = (security.body as { levels?: unknown }).levels;
  return Array.isArray(levels) && levels.length === 0;
}

/** The subset of these project keys proven open to everyone. One failure never fails the rest. */
export async function openProjects(get: JiraGet, projectKeys: Iterable<string>): Promise<Set<string>> {
  const out = new Set<string>();
  for (const k of new Set(projectKeys)) {
    try {
      if (await isOpen(get, k)) out.add(k);
    } catch (e) {
      console.error(`graph sync: could not tell whether project ${k} is open, so its keys stay out: ${String(e)}`);
    }
  }
  return out;
}
