/**
 * The one five-minute scheduled trigger. Forge allows at most one `fiveMinute` scheduledTrigger per app
 * (forge lint, CLI 16: "Manifest must not contain more than 1 fiveMinute scheduledTrigger interval modules"),
 * and both the kit reaper (kit design 10) and the comment flush (design 5) need that cadence. So one handler
 * runs both, reaper first, and a failure in one never skips the other. Neither part calls a model.
 * The optional graph sweep (src/graph/sync.ts graphSweep) runs last: it starts a Rovo search sync for causes a
 * missed request left queued.
 */
/** The KVS subset atMostEvery needs (SettingsKvs fits). */
interface ClockKvs { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> }

/**
 * Wraps a five-minute part so it runs at most once per `everyMs`, remembered in KVS under `key`. The graph sweep
 * costs two SQL reads, and every job that changes causes already asks for a sync, so the sweep is only a
 * safety net: hourly is enough, and it saves about 550 Forge SQL requests a day per site.
 */
export function atMostEvery<T>(
  kv: ClockKvs, key: string, everyMs: number, part: () => Promise<T>, now: () => number = Date.now,
): () => Promise<T | null> {
  return async () => {
    const last = Number(await kv.get(key));
    const at = now();
    if (Number.isFinite(last) && at - last < everyMs) return null;
    await kv.set(key, at);
    return part();
  };
}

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
