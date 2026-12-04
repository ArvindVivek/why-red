// Forge handler exports (build-plan 4.1 handler map; lead-owned). Only onConnectionChange is still a stub
// (WP-F3): it logs to the console and reports no success.
//   index.ingest              src/ingest/webtrigger.ts       (WP-F1)
//   index.fiveMinute          src/jobs/fiveMinute.ts: kit reaper, then index.flushComments (src/jobs/flushComments.ts)
//   index.retention           src/jobs/retention.ts          (WP-F1)
//   index.verdictResolver     src/resolvers/verdictResolver.ts (WP-F5)
//   index.verdictDynamic      src/resolvers/verdictDynamic.ts  (WP-F5)
//   index.appResolver         src/resolvers/appResolver.ts   (WP-F6)
//   index.onConnectionChange  src/graph/connector.ts         (WP-F3, waiting on SC1)
//   index.whyRed              src/rovo/whyRed.ts             (WP-F5)
//   kit handlers              kit contract C10: jobConsumer as kitJobConsumer, reaperTrigger as kitReaper,
//                             installTrigger as kitInstall
// './kitRuntime' must stay the first import: appResolver calls kit() when its module loads.
import './kitRuntime';
import { BRAND } from './brand';
import { sqlCounter } from './store/sqlStore';
import { forgeSecretKvs, readSecret } from './ingest/secret';
import { makeIngestHandler } from './ingest/webtrigger';
import { makeFlushComments } from './jobs/flushComments';
import { makeFiveMinute } from './jobs/fiveMinute';
import { makePersonalDataHandler, reaperTrigger } from './kit';
import { privacyAdapter } from './privacy/adapter';
import { makeRetention } from './jobs/retention';
import { registerAllJobs } from './jobs/registry';
import { setAppDeps } from './resolvers/appResolver';
import { appDeps, getStore } from './wiring';

setAppDeps(appDeps());
registerAllJobs();

export const ingest = makeIngestHandler({
  getStore, getSecret: async () => readSecret(forgeSecretKvs()), counter: sqlCounter(),
});
export const flushComments = makeFlushComments(getStore);
// Forge allows one fiveMinute trigger per app, so the kit reaper and the comment flush share it.
export const fiveMinute = makeFiveMinute(reaperTrigger, flushComments);
export const retention = makeRetention(getStore);
// Weekly personal data report (kit C20): the kit adds kit_job owners; the adapter adds seed-payload leads.
export const personalData = makePersonalDataHandler(privacyAdapter());
export { verdictResolver } from './resolvers/verdictResolver';
export { verdictDynamic } from './resolvers/verdictDynamic';
export { appResolver } from './resolvers/appResolver';
export const onConnectionChange = async (): Promise<{ success: boolean }> => {
  console.error(`[${BRAND.slug}] handler onConnectionChange is not built yet`);
  return { success: false };
};
export { whyRed } from './rovo/whyRed';
export { jobConsumer as kitJobConsumer, reaperTrigger as kitReaper, installTrigger as kitInstall } from './kit';
