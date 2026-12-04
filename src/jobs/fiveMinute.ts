/**
 * The one five-minute scheduled trigger. Forge allows at most one `fiveMinute` scheduledTrigger per app
 * (forge lint, CLI 16: "Manifest must not contain more than 1 fiveMinute scheduledTrigger interval modules"),
 * and both the kit reaper (kit design 10) and the comment flush (design 5) need that cadence. So one handler
 * runs both, reaper first, and a failure in one never skips the other. Neither part calls a model.
 * The optional graph sweep (src/graph/sync.ts graphSweep) runs last: it starts a Rovo search sync for causes a
 * missed request left queued.
 */
export function makeFiveMinute(
  reap: (event: unknown, context: unknown) => Promise<unknown>,
  flush: () => Promise<unknown>,
  graph?: () => Promise<unknown>,
): (event: unknown, context: unknown) => Promise<{ reaper: unknown; flush: unknown; graph?: unknown }> {
  return async (event, context) => {
    const reaper = await reap(event, context).catch((e: unknown) => {
      console.error('five-minute: reaper failed', e);
      return null;
    });
    const flushed = await flush().catch((e: unknown) => {
      console.error('five-minute: flush failed', e);
      return null;
    });
    if (!graph) return { reaper, flush: flushed };
    const swept = await graph().catch((e: unknown) => {
      console.error('five-minute: graph sweep failed', e);
      return null;
    });
    return { reaper, flush: flushed, graph: swept };
  };
}
