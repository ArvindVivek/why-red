// The kit's two UI resolvers (contract C14). Apps call registerKitResolvers(resolver) once on
// their own @forge/resolver instance; JobProgress and LimitsLine then invoke these keys.
import type Resolver from '@forge/resolver';
import { readLimits } from './caps';
import { getInstallId } from './internal/install';
import { getJob } from './jobs';
import type { JobStatus, LimitsInfo } from './types';

export const KIT_GET_JOB = 'kit.getJob';
export const KIT_LIMITS = 'kit.limits';

export function registerKitResolvers(resolver: Resolver): void {
  resolver.define(KIT_GET_JOB, async ({ payload }: { payload?: { jobId?: unknown } }): Promise<JobStatus> =>
    getJob(typeof payload?.jobId === 'string' ? payload.jobId : ''),
  );
  resolver.define(KIT_LIMITS, async (): Promise<LimitsInfo> => readLimits(getInstallId()));
}
