/**
 * The one five-minute scheduled trigger. Forge allows at most one `fiveMinute` scheduledTrigger per app
 * (forge lint, CLI 16: "Manifest must not contain more than 1 fiveMinute scheduledTrigger interval modules"),
 * and both the kit reaper (kit design 10) and the comment flush (design 5) need that cadence. So one handler
 * runs both, reaper first, and a failure in one never skips the other. Neither part calls a model.
 */
export function makeFiveMinute(
  reap: (event: unknown, context: unknown) => Promise<unknown>,
  flush: () => Promise<unknown>,
): (event: unknown, context: unknown) => Promise<{ reaper: unknown; flush: unknown }> {
  return async (event, context) => {
    const reaper = await reap(event, context).catch((e: unknown) => {
      console.error('five-minute: reaper failed', e);
      return null;
    });
    const flushed = await flush().catch((e: unknown) => {
      console.error('five-minute: flush failed', e);
      return null;
    });
    return { reaper, flush: flushed };
  };
}
