// The one runtime seam to forge-agent-kit. App code calls kit().<fn> instead of importing src/kit/ directly,
// so tests install a fake with setKitRuntime() and never load @forge/llm, @forge/sql or @forge/events (they
// cannot load outside Forge). src/index.ts calls setKitRuntime(realKit) once at module load.
import type * as Kit from './kit';
// errors.ts imports nothing, so this value import is safe in tests; the kit job runner shows its message as is.
export { KitUserError } from './kit/internal/errors';

export interface KitRuntime {
  getLlm: typeof Kit.getLlm;
  defineJob: typeof Kit.defineJob;
  enqueue: typeof Kit.enqueue;
  getJob: typeof Kit.getJob;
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
