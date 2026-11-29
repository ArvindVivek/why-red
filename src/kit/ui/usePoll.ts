// Polling hook for JobProgress (contract C14). Browser code: it never imports src/config.ts or
// anything that reads process.env, so every UI timing constant lives here.
import { useEffect, useRef } from 'react';

// Fast phase: a job step usually finishes in a few seconds, and 1.5 s feels live without
// flooding the resolver (each poll is one Forge invocation).
export const POLL_FAST_MS = 1_500;
// Slow phase: a job that is still running after a minute is a long one (a model call retrying),
// so we back off to save invocations.
export const POLL_SLOW_MS = 5_000;
// When the fast phase ends.
export const POLL_SLOW_AFTER_MS = 60_000;
// A few failed polls in a row is a network blip; this many in a row means we cannot reach the
// app, and waiting longer would leave the person looking at a bar that never moves.
export const POLL_MAX_CONSECUTIVE_ERRORS = 5;

/** How long to wait before the next poll, given how long polling has been running. */
export function pollDelayMs(elapsedMs: number): number {
  return elapsedMs >= POLL_SLOW_AFTER_MS ? POLL_SLOW_MS : POLL_FAST_MS;
}

export interface UsePollOptions<T> {
  /** One poll. A rejection counts as a failed poll. */
  poll: () => Promise<T>;
  /** Called with each good result. Return true to stop polling. */
  onResult: (value: T) => boolean;
  /** Called once when too many polls fail in a row; polling stops. */
  onGiveUp: () => void;
  /** Polling restarts (and its clock resets) whenever this changes. */
  resetKey: string;
}

/**
 * Polls on the schedule above until `onResult` returns true, the key changes, or the component
 * unmounts. The first poll runs immediately. Detail about failed polls goes to the console only.
 */
export function usePoll<T>({ poll, onResult, onGiveUp, resetKey }: UsePollOptions<T>): void {
  // Latest callbacks, so a re-render never restarts the schedule.
  const latest = useRef({ poll, onResult, onGiveUp });
  useEffect(() => {
    latest.current = { poll, onResult, onGiveUp };
  });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const startedAt = Date.now();

    const tick = async (): Promise<void> => {
      try {
        const value = await latest.current.poll();
        if (cancelled) return;
        failures = 0;
        if (latest.current.onResult(value)) return;
      } catch (e) {
        if (cancelled) return;
        failures += 1;
        console.error('[forge-agent-kit/ui] poll failed', e);
        if (failures >= POLL_MAX_CONSECUTIVE_ERRORS) {
          latest.current.onGiveUp();
          return;
        }
      }
      timer = setTimeout(() => void tick(), pollDelayMs(Date.now() - startedAt));
    };

    void tick();
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [resetKey]);
}
