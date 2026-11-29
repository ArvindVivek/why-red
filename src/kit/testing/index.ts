// The kit's test fakes (contract C19), vendored to src/kit/testing by sync-kit. Apps import
// them in tests only; app bundles never import this folder (the bundle smoke check proves the
// kit's own bundle never does). api and events use vitest's vi, so load them under vitest.
// For a plain Node script, import './node' (useNodeRuntime) directly; it never loads vitest.
export { apiModule, fakeApi, type FakeRequest, type FakeResponse } from './api';
export {
  bridgeModule,
  fakeBridge,
  FakeBridge,
  nextUtcMidnightIso,
  type FakeBridgeCall,
  type FakeBridgeHandler,
  type FakeInvoke,
  type FakeJiraRequest,
  type FakeRequestJiraHandler,
  type FakeRouterCall,
} from './bridge';
export { createFakeClock, installFakeClock, type FakeClock } from './clock';
export { eventsModule, FakeQueue, FakeQueueHub, queueHub, type PushRecord } from './events';
export { fakeKvs, FakeKvs, FakeTransaction, KvsKeyExistsError, kvsModule, ttlToSeconds } from './kvs';
export { fakeLlm, FakeForgeLlm, llmApiError, llmModule, promptValidationError } from './llm';
export { duplicateKeyError, fakeErrorCodes, fakeMigrationRunner, FakeMigrationRunner, fakeSql, FakeSql, FakeTable, type SqlCall } from './sql';
export { useNodeRuntime, type NodeRuntime, type NodeRuntimeOptions } from './node';
export { DEFAULT_TEST_JOB, runInJob, type JobContextInfo } from './job';
