// Forge handler exports (build-plan 4.1 handler map; lead-owned).
//   index.ingest              src/ingest/webtrigger.ts       (WP-F1)
//   index.fiveMinute          src/jobs/fiveMinute.ts: kit reap (with the kit's fallback migrations hourly), then
//                             index.flushComments (src/jobs/flushComments.ts, only while comments may be due),
//                             then the hourly Rovo search sweep (src/graph/sync.ts graphSweep)
//   index.retention           src/jobs/retention.ts          (WP-F1)
//   index.verdictResolver     src/resolvers/verdictResolver.ts (WP-F5)
//   index.verdictDynamic      src/resolvers/verdictDynamic.ts  (WP-F5)
//   index.appResolver         src/resolvers/appResolver.ts   (WP-F6)
//   index.onConnectionChange  src/graph/connector.ts         (WP-F3)
//   index.whyRed              src/rovo/whyRed.ts             (WP-F5)
//   kit handlers              kit contract C10: jobConsumer as kitJobConsumer, reaperTrigger as kitReaper,
//                             installTrigger as kitInstall
// './kitRuntime' must stay the first import: appResolver calls kit() when its module loads.
import './kitRuntime';
import { sqlCounter } from './store/sqlStore';
import { makeOnConnectionChange } from './graph/connector';
import { graphSweep } from './graph/sync';
import { forgeSettingsKvs } from './settings';
import { forgeSecretKvs, readSecret } from './ingest/secret';
import { makeIngestHandler } from './ingest/webtrigger';
import { makeFlushComments } from './jobs/flushComments';
import { atMostEvery, makeFiveMinute } from './jobs/fiveMinute';
import { makePersonalDataHandler, reap, reaperTrigger } from './kit';
import { privacyAdapter } from './privacy/adapter';
import { makeRetention } from './jobs/retention';
import { registerAllJobs } from './jobs/registry';
import { setAppDeps } from './resolvers/appResolver';
import { appDeps, connectorDeps, getStore, openProjectsAsApp } from './wiring';

setAppDeps(appDeps());
registerAllJobs();

export const ingest = makeIngestHandler({
  getStore, getSecret: async () => readSecret(forgeSecretKvs()), counter: sqlCounter(),
});
// Forge SQL is metered, so an idle tick costs one reaper read and no other SQL (src/jobs/fiveMinute.ts):
// the flush runs only while comments may be due, the graph sweep and the kit's fallback migrations hourly.
const HOUR_MS = 3_600_000;
const kv = forgeSettingsKvs();
export const flushComments = makeFlushComments(getStore, { kv });
const reaperWithMigrations = atMostEvery(kv, 'sc:reaper-migrations-at', HOUR_MS, () => reaperTrigger({}, {}));
const reaper = async (): Promise<unknown> => (await reaperWithMigrations()) ?? { requeued: await reap() };
const sweep = atMostEvery(kv, 'sc:graph-sweep-at', HOUR_MS, async () => graphSweep(await getStore(), kv, Date.now(), openProjectsAsApp));
// Forge allows one fiveMinute trigger per app, so the kit reaper, the comment flush and the graph sweep share it.
export const fiveMinute = makeFiveMinute(reaper, flushComments, sweep);
export const retention = makeRetention(getStore);
// Weekly personal data report (kit C20): the kit adds kit_job owners; the adapter adds seed-payload leads.
export const personalData = makePersonalDataHandler(privacyAdapter());
export { verdictResolver } from './resolvers/verdictResolver';
export { verdictDynamic } from './resolvers/verdictDynamic';
export { appResolver } from './resolvers/appResolver';
export const onConnectionChange = makeOnConnectionChange(connectorDeps);
export { whyRed } from './rovo/whyRed';
export { jobConsumer as kitJobConsumer, reaperTrigger as kitReaper, installTrigger as kitInstall } from './kit';
