// Jira project create, read and delete for the seeder (contract C13). An optional kit module
// (v0.2.9): an app that never creates projects leaves out "seed/jira-project" in kit.config.json,
// so forge lint stops asking for manage:jira-configuration. Pure HTTP.
import { asApp, route } from '@forge/api';
import { deleteAt, failed, JSON_HEADERS, keyAt, readIdAndKey } from './http';

// Template keys per project type. Live on cg26-build (2026-12-04): the software template works.
// The documented service template (simplified-it-service-management, v0.1.1) answers 400 "The
// project template specified does not exist"; simplified-external-service-desk is the one that
// creates a JSM project over REST there (On Notice). See docs/spikes.md for the desk lookup.
export const SOFTWARE_TEMPLATE = 'com.pyxis.greenhopper.jira:gh-simplified-agility-kanban';
export const SERVICE_DESK_TEMPLATE = 'com.atlassian.servicedesk:simplified-external-service-desk';

export async function createProject(
  key: string,
  name: string,
  type: 'software' | 'service_desk',
  leadAccountId: string,
): Promise<{ id: string; key: string }> {
  const r = await asApp().requestJira(route`/rest/api/3/project`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      key,
      name,
      projectTypeKey: type,
      projectTemplateKey: type === 'software' ? SOFTWARE_TEMPLATE : SERVICE_DESK_TEMPLATE,
      leadAccountId,
      assigneeType: 'PROJECT_LEAD',
    }),
  });
  if (r.status !== 200 && r.status !== 201) throw failed('create project', r.status);
  return readIdAndKey(r, 'create project');
}

/** The project's key, or null when the project is gone. `fallbackKey` is used if the reply omits it. */
export function projectKeyOf(id: string, fallbackKey: string): Promise<string | null> {
  return keyAt(route`/rest/api/3/project/${id}`, 'project', fallbackKey);
}

/** enableUndo=false skips the Jira trash, so the key is free for the next seed (C13, C16). */
export function deleteProject(id: string): Promise<boolean> {
  return deleteAt(route`/rest/api/3/project/${id}?enableUndo=false`, 'project');
}
