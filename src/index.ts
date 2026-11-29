// Forge handler exports (build-plan 4.1 handler map; lead-owned). Each handler moves to its owner's file as
// that package lands; until then a stub answers with a plain "not ready" result and logs to the console.
//   index.ingest              src/ingest/webtrigger.ts       (WP-F1, waiting on the kit)
//   index.flushComments       src/jobs/flushComments.ts      (WP-F2)
//   index.retention           src/jobs/retention.ts          (WP-F1, waiting on the kit)
//   index.verdictResolver     src/resolvers/verdictResolver.ts (WP-F5, waiting on SC2)
//   index.verdictDynamic      src/resolvers/verdictDynamic.ts  (WP-F5, waiting on SC2)
//   index.appResolver         src/resolvers/appResolver.ts   (WP-F6)
//   index.onConnectionChange  src/graph/connector.ts         (WP-F3, waiting on SC1)
//   index.whyRed              src/rovo/whyRed.ts             (WP-F5)
//   kit handlers              re-exported from src/kit after the Dec 1 sync (kit contract C10 names:
//                             jobConsumer as kitJobConsumer, reaperTrigger as kitReaper, installTrigger as kitInstall)
import { BRAND } from './brand';
import { registerAllJobs } from './jobs/registry';

registerAllJobs();

function notReady(name: string) {
  return async (): Promise<{ statusCode: number; body: string }> => {
    console.error(`[${BRAND.slug}] handler ${name} is not built yet`);
    const message = `${BRAND.displayName} is still being set up. Try again later.`;
    return { statusCode: 503, body: JSON.stringify({ message }) };
  };
}

export const ingest = notReady('ingest');
export const flushComments = notReady('flushComments');
export const retention = notReady('retention');
export const verdictResolver = notReady('verdictResolver');
export const verdictDynamic = notReady('verdictDynamic');
export const appResolver = notReady('appResolver');
export const onConnectionChange = async (): Promise<{ success: boolean }> => {
  console.error(`[${BRAND.slug}] handler onConnectionChange is not built yet`);
  return { success: false };
};
export const whyRed = notReady('whyRed');
