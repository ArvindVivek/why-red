// The kit's UI resolvers (contract C14, C18). Apps call registerKitResolvers(resolver) once on
// their own @forge/resolver instance; JobProgress and LimitsLine then invoke these keys.
// Access: kit.getJob shows a job's data only to its starter or whom canViewJob allows;
// kit.limits returns only site-wide usage numbers; kit.setAiEnabled needs a site admin.
import { asUser, route } from '@forge/api';
import type Resolver from '@forge/resolver';
import { setAiEnabled } from './ai-switch';
import { wrapResult } from './envelope';
import { readLimits } from './caps';
import { JOB_FAILED_MESSAGE } from './config';
import { getInstallId } from './internal/install';
import { errorFields, logSafe, logWarn } from './internal/log';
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
  isAdmin?: (req: KitResolverRequest) => boolean | Promise<boolean>;
  /**
   * Lets a caller who did not start a job see its saved state and messages, for example a site
   * admin on an admin-only page, or anyone for a job whose results are shared on purpose. The
   * person who started the job always may. Any error means no.
   */
  canViewJob?: (req: KitResolverRequest, job: JobInfo) => boolean | Promise<boolean>;
  /**
   * v0.1.1. Filters a finished job's saved state before `kit.getJob` sends it to a caller who may
   * view the job (the owner, or a `canViewJob` yes). One function for every job type (switch on
   * `job.type`), or a map from job type to function; a type with no entry in the map is sent as
   * saved. Return the state to send, or `undefined` to send none. Any error sends none.
   * Keep job state to counts and ids the caller may already see: state is read as the app, so
   * issue or page content in it can reach a person who may not open that issue or page.
   */
  stateFor?: JobStateFilter | Record<string, JobStateFilter>;
}

/** v0.1.1. What `stateFor` gets: the request, the job, and the state the last step saved. */
export type JobStateFilter = (req: KitResolverRequest, job: JobInfo, state: unknown) => unknown;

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
    logWarn('resolvers', 'canViewJob threw', errorFields(e));
    return false;
  }
}

// The filter for this job's type, if the app gave one.
function filterFor(stateFor: KitResolverOptions['stateFor'], type: string): JobStateFilter | undefined {
  if (stateFor === undefined) return undefined;
  if (typeof stateFor === 'function') return stateFor;
  return Object.prototype.hasOwnProperty.call(stateFor, type) ? stateFor[type] : undefined;
}

// Runs the app's state filter. A throw (or a rejected promise) sends no state: fail closed.
async function filteredState(req: KitResolverRequest, job: JobInfo, state: unknown, stateFor: KitResolverOptions['stateFor']): Promise<unknown> {
  const filter = filterFor(stateFor, job.type);
  if (!filter) return state;
  try {
    return await filter(req, job, state);
  } catch (e) {
    logWarn('resolvers', 'stateFor threw', errorFields(e));
    return undefined;
  }
}

/**
 * True when the calling user is a Jira admin (ADMINISTER), asked as the user so Jira decides.
 * Any error or unexpected reply counts as not an admin (contract C18).
 *
 * Jira only, since v0.1.2: the old Confluence fallback called /wiki/rest/api/user/current, and
 * forge lint flags that path as needing read:confluence-user in every app that bundles the kit,
 * whether or not the code runs. A Confluence-only app passes its own `isAdmin` option.
 */
export async function isSiteAdmin(): Promise<boolean> {
  try {
    const jira = await asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    if (!jira.ok) return false;
    const body = (await jira.json()) as { permissions?: { ADMINISTER?: { havePermission?: unknown } } };
    return body.permissions?.ADMINISTER?.havePermission === true;
  } catch {
    return false;
  }
}

/**
 * v0.2.4. `resolver.define(key, fn)`, with the result sent in the kit envelope, so `null` and
 * `undefined` reach the browser as themselves: Forge delivers a bare `null` to `invoke` as `{}`.
 * Call it from the UI with `invokeResolver` (kit UI), which unwraps it. A throw still rejects the
 * `invoke` as before.
 */
export function defineResolver<R>(resolver: Resolver, key: string, fn: (req: KitResolverRequest) => R | Promise<R>): void {
  resolver.define(key, async (req: KitResolverRequest) => wrapResult(await fn(req)));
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
      // The counts are progress like step and total (two numbers), so everyone gets them too.
      const only: JobStatus = { status: job.status, step: job.step, total: job.total, message: JOB_STATUS_ONLY_MESSAGES[job.status] };
      if (job.progress) only.progress = job.progress;
      return only;
    }
    // A job's saved state goes to the UI only once the job is done, so polls stay small.
    if (job.state === undefined) return job;
    const rest: JobStatus = { ...job };
    delete rest.state;
    if (job.status !== 'done') return rest;
    const state = await filteredState(req, info, job.state, options.stateFor);
    return state === undefined ? rest : { ...rest, state };
  });

  resolver.define(KIT_LIMITS, async (): Promise<LimitsInfo> => readLimits(getInstallId()));

  resolver.define(KIT_SET_AI_ENABLED, async (req: KitResolverRequest): Promise<{ ok: boolean; aiOn?: boolean }> => {
    const enabled = (req.payload as { enabled?: unknown } | undefined)?.enabled;
    if (typeof enabled !== 'boolean') return { ok: false };
    let allowed = false;
    try {
      allowed = await isAdmin(req);
    } catch (e) {
      logWarn('resolvers', 'admin check threw', errorFields(e));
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
