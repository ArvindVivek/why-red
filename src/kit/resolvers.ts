// The kit's UI resolvers (contract C14, C18). Apps call registerKitResolvers(resolver) once on
// their own @forge/resolver instance; JobProgress and LimitsLine then invoke these keys.
// Access: kit.getJob shows a job's data only to its starter or whom canViewJob allows;
// kit.limits returns only site-wide usage numbers; kit.setAiEnabled needs a site admin.
import { asUser, route } from '@forge/api';
import type Resolver from '@forge/resolver';
import { setAiEnabled } from './ai-switch';
import { readLimits } from './caps';
import { JOB_FAILED_MESSAGE } from './config';
import { getInstallId } from './internal/install';
import { logSafe, logWarn } from './internal/log';
import { readJob, type JobInfo } from './jobs';
import type { JobStatus, LimitsInfo } from './types';

export const KIT_GET_JOB = 'kit.getJob';
export const KIT_LIMITS = 'kit.limits';
export const KIT_SET_AI_ENABLED = 'kit.setAiEnabled';

/** The resolver request fields the admin check may use. */
export interface KitResolverRequest {
  payload?: unknown;
  context?: unknown;
}

export interface KitResolverOptions {
  /**
   * Decides whether the caller may turn AI on or off for the site. The default asks the product,
   * as the calling user, whether they are a site admin (isSiteAdmin). Any error means no.
   */
  isAdmin?: (req: KitResolverRequest) => Promise<boolean>;
  /**
   * Lets a caller who did not start a job see its saved state and messages, for example a site
   * admin on an admin-only page, or anyone for a job whose results are shared on purpose. The
   * person who started the job always may. Any error means no.
   */
  canViewJob?: (req: KitResolverRequest, job: JobInfo) => boolean | Promise<boolean>;
}

// What kit.getJob tells a caller who may not see the job's own messages: progress only.
export const JOB_STATUS_ONLY_MESSAGES: Record<JobStatus['status'], string> = {
  queued: 'Waiting to start.',
  running: 'Working on it.',
  done: 'All done.',
  failed: JOB_FAILED_MESSAGE,
};

function callerAccountId(req: KitResolverRequest): string | undefined {
  const id = (req.context as { accountId?: unknown } | undefined)?.accountId;
  return typeof id === 'string' && id !== '' ? id : undefined;
}

async function mayViewJob(req: KitResolverRequest, job: JobInfo, canViewJob: KitResolverOptions['canViewJob']): Promise<boolean> {
  const caller = callerAccountId(req);
  if (caller !== undefined && job.owner !== null && caller === job.owner) return true;
  if (!canViewJob) return false;
  try {
    return (await canViewJob(req, job)) === true;
  } catch (e) {
    logWarn('resolvers', 'canViewJob threw', { error: e instanceof Error ? e.name : 'unknown' });
    return false;
  }
}

/**
 * True when the calling user is a site admin: Jira ADMINISTER, or for a Confluence app the
 * Confluence 'administer' operation. Both calls run as the user, so the product decides.
 * Any error or unexpected reply counts as not an admin. Live check pending (contract C18).
 */
export async function isSiteAdmin(): Promise<boolean> {
  try {
    const jira = await asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    if (jira.ok) {
      const body = (await jira.json()) as { permissions?: { ADMINISTER?: { havePermission?: unknown } } };
      return body.permissions?.ADMINISTER?.havePermission === true;
    }
  } catch {
    // Not a Jira app, or Jira is unreachable: try Confluence below.
  }
  try {
    const wiki = await asUser().requestConfluence(route`/wiki/rest/api/user/current?expand=operations`);
    if (!wiki.ok) return false;
    const body = (await wiki.json()) as { operations?: { operation?: unknown; targetType?: unknown }[] };
    return (body.operations ?? []).some((o) => o.operation === 'administer' && o.targetType === 'application');
  } catch {
    return false;
  }
}

export function registerKitResolvers(resolver: Resolver, options: KitResolverOptions = {}): void {
  const isAdmin = options.isAdmin ?? (() => isSiteAdmin());

  resolver.define(KIT_GET_JOB, async (req: KitResolverRequest): Promise<JobStatus> => {
    const jobId = (req.payload as { jobId?: unknown } | undefined)?.jobId;
    const { status: job, info } = await readJob(typeof jobId === 'string' ? jobId : '');
    // Not found, or kit_job not readable yet: the kit's own message, with no job data in it.
    if (info === null) return job;
    // Anyone may poll progress; only the starter (or whom canViewJob allows) sees the saved state
    // and the step messages, which can carry app data (security review, 2026-11-28).
    if (!(await mayViewJob(req, info, options.canViewJob))) {
      return { status: job.status, step: job.step, total: job.total, message: JOB_STATUS_ONLY_MESSAGES[job.status] };
    }
    // A job's saved state goes to the UI only once the job is done, so polls stay small.
    if (job.status === 'done' || job.state === undefined) return job;
    const rest: JobStatus = { ...job };
    delete rest.state;
    return rest;
  });

  resolver.define(KIT_LIMITS, async (): Promise<LimitsInfo> => readLimits(getInstallId()));

  resolver.define(KIT_SET_AI_ENABLED, async (req: KitResolverRequest): Promise<{ ok: boolean; aiOn?: boolean }> => {
    const enabled = (req.payload as { enabled?: unknown } | undefined)?.enabled;
    if (typeof enabled !== 'boolean') return { ok: false };
    let allowed = false;
    try {
      allowed = await isAdmin(req);
    } catch (e) {
      logWarn('resolvers', 'admin check threw', { error: e instanceof Error ? e.name : 'unknown' });
    }
    if (!allowed) {
      logSafe('resolvers', 'ai switch refused: not a site admin');
      return { ok: false };
    }
    await setAiEnabled(enabled);
    logSafe('resolvers', 'ai switch set', { enabled });
    return { ok: true, aiOn: (await readLimits(getInstallId())).aiOn };
  });
}
