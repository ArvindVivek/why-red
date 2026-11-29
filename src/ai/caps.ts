// App-level AI cost caps (design 5, "Cost caps"). The kit has its own token and dollar caps; these two protect the
// site from a burst of pair calls and from one user spamming the paste box. Time is always passed in, never read here.
import { sqlCounter } from '../store/sqlStore';

/** Design 5: at most 30 sameCause calls per install per hour. A week of data needs about 15, so 30 leaves room to
 *  reload once, yet a loop or a replay storm cannot run up the bill. Beyond it, pairs stay separate. */
export const PAIR_CALLS_PER_HOUR = 30;
/** Design 5: paste-box naming is capped at 20 per user per day, enough for a demo, too few to abuse. */
export const PASTE_NAMES_PER_USER_PER_DAY = 20;

/** Increments a counter inside a window and returns the new count. A new window starts again at 1. */
export interface CapCounter {
  incr(key: string, windowKey: string): Promise<number>;
}

export interface AiCaps {
  /** True while the install is under 30 pair calls in the UTC hour of `nowIso`. Counts the call it allows. */
  allowPair(nowIso: string): Promise<boolean>;
  /** True while the user is under 20 paste-box names in the UTC day of `nowIso`. Counts the call it allows. */
  allowPaste(accountId: string, nowIso: string): Promise<boolean>;
}

export function memoryCounter(): CapCounter {
  const counts = new Map<string, number>();
  return {
    async incr(key, windowKey) {
      const k = `${key}|${windowKey}`;
      const n = (counts.get(k) ?? 0) + 1;
      counts.set(k, n);
      return n;
    },
  };
}

/** "2026-11-28T14" for the UTC hour. Throws RangeError on an unparseable time. */
function hourKey(nowIso: string): string {
  return new Date(nowIso).toISOString().slice(0, 13);
}

function dayKey(nowIso: string): string {
  return new Date(nowIso).toISOString().slice(0, 10);
}

export function createCaps(
  counter: CapCounter,
  limits: { pairsPerHour?: number; pastesPerDay?: number } = {},
): AiCaps {
  const pairsPerHour = limits.pairsPerHour ?? PAIR_CALLS_PER_HOUR;
  const pastesPerDay = limits.pastesPerDay ?? PASTE_NAMES_PER_USER_PER_DAY;
  return {
    async allowPair(nowIso) {
      // A bad timestamp means we cannot tell which window we are in; spending money blind is worse than a rules answer.
      let window: string;
      try {
        window = hourKey(nowIso);
      } catch {
        return false;
      }
      return (await counter.incr('sc:ai:pair', window)) <= pairsPerHour;
    },
    async allowPaste(accountId, nowIso) {
      let window: string;
      try {
        window = dayKey(nowIso);
      } catch {
        return false;
      }
      return (await counter.incr(`sc:ai:paste:${accountId}`, window)) <= pastesPerDay;
    },
  };
}

/**
 * The production caps: atomic counters in Forge SQL (sqlCounter, STATUS finding 4), per install. KVS has no
 * increment, so a read-then-write KVS counter let racing job steps both pass the last slot.
 */
export function sqlCaps(counter: CapCounter = sqlCounter()): AiCaps {
  return createCaps(counter);
}
