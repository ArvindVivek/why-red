// The one runtime seam to forge-agent-kit. App code calls kit().<fn> instead of importing src/kit/ directly,
// so tests install a fake with setKitRuntime() and never reach Forge KVS, SQL or the queue.
// src/kitRuntime.ts calls setKitRuntime(realKit) once at module load.
import type * as Kit from './kit';
// Since kit v0.1.0 the barrel loads in Node and vitest; the kit job runner shows this error's message as is.
export { KitUserError } from './kit';

export interface KitRuntime {
  getLlm: typeof Kit.getLlm;
  defineJob: typeof Kit.defineJob;
  enqueue: typeof Kit.enqueue;
  getJob: typeof Kit.getJob;
  findActiveJob: typeof Kit.findActiveJob;
  runEval: typeof Kit.runEval;
  lastEval: typeof Kit.lastEval;
  canRerun: typeof Kit.canRerun;
  ensureProject: typeof Kit.ensureProject;
  ensureIssue: typeof Kit.ensureIssue;
  ensureComment: typeof Kit.ensureComment;
  removeAll: typeof Kit.removeAll;
  withSeedTag: typeof Kit.withSeedTag;
  runInRovoAction: typeof Kit.runInRovoAction;
  registerMigrations: typeof Kit.registerMigrations;
  registerKitResolvers: typeof Kit.registerKitResolvers;
  getInstallId: typeof Kit.getInstallId;
}

let runtime: Partial<KitRuntime> | null = null;

export function setKitRuntime(r: Partial<KitRuntime> | null): void {
  runtime = r;
}

export function kit(): KitRuntime {
  return new Proxy({} as KitRuntime, {
    get(_t, name: string) {
      const fn = runtime?.[name as keyof KitRuntime];
      if (!fn) throw new Error(`forge-agent-kit: ${name} is not available (kit not synced, or not set in this test)`);
      return fn;
    },
  });
}
