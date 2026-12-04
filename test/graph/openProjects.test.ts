import { describe, expect, it, vi } from 'vitest';
import { openProjects, type JiraGet } from '../../src/graph/openProjects';

type Answer = { ok: true; body: unknown } | { ok: false; status: number };

function jira(routes: Record<string, Answer>): JiraGet {
  return async (path) => routes[path] ?? { ok: false, status: 404 };
}

const grant = (type: string, parameter?: string) => ({ permission: 'BROWSE_PROJECTS', holder: { type, parameter } });

function project(key: string, schemeId: number, grants: unknown[], security: Answer = { ok: false, status: 404 }): Record<string, Answer> {
  return {
    [`/rest/api/3/project/${key}/permissionscheme`]: { ok: true, body: { id: schemeId } },
    [`/rest/api/3/permissionscheme/${schemeId}/permission`]: { ok: true, body: { permissions: grants } },
    [`/rest/api/3/project/${key}/issuesecuritylevelscheme`]: security,
  };
}

describe('openProjects', () => {
  it('counts a project open only when anyone or any logged-in user may browse it and no issue security applies', async () => {
    const get = jira({
      ...project('SHOP', 1, [grant('applicationRole')]),
      ...project('PUB', 2, [grant('anyone')]),
      ...project('HR', 3, [grant('group', 'hr-team'), grant('projectRole', '10002')]),
      ...project('ROLE', 4, [grant('applicationRole', 'jira-software')]),
      ...project('SEC', 5, [grant('applicationRole')], { ok: true, body: { id: 77 } }),
      ...project('ODD', 6, [grant('applicationRole')], { ok: false, status: 403 }),
    });
    expect(await openProjects(get, ['SHOP', 'PUB', 'HR', 'ROLE', 'SEC', 'ODD', 'GONE'])).toEqual(new Set(['SHOP', 'PUB']));
  });

  it('counts an issue security scheme as closed when it has any level or no levels list, open with zero levels', async () => {
    const sec = (body: unknown): Answer => ({ ok: true, body });
    const get = jira({
      ...project('TEAM', 1, [grant('applicationRole')], sec({ id: 10017, name: 'TEAM: Simplified Issue Security Scheme', levels: [] })),
      ...project('LVL', 1, [grant('applicationRole')], sec({ id: 9, levels: [{ id: '1', name: 'Staff only' }] })),
      ...project('NOLIST', 1, [grant('applicationRole')], sec({ id: 9 })),
      ...project('ODDLIST', 1, [grant('applicationRole')], sec({ id: 9, levels: 'none' })),
    });
    expect(await openProjects(get, ['TEAM', 'LVL', 'NOLIST', 'ODDLIST'])).toEqual(new Set(['TEAM']));
  });

  it('treats a thrown call as closed and still checks the rest', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const routes = project('SHOP', 1, [grant('applicationRole')]);
    const get: JiraGet = async (path) => {
      if (path.includes('/BAD/')) throw new Error('network');
      return routes[path] ?? { ok: false, status: 404 };
    };
    expect(await openProjects(get, ['BAD', 'SHOP'])).toEqual(new Set(['SHOP']));
    err.mockRestore();
  });
});
