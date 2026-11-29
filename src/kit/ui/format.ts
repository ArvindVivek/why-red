// Plain-language helpers for the limits copy, shared by LimitsLine and SampleLimitReached.
import type { LimitsInfo } from '../types';

/**
 * `resetsAt` as a local clock time such as "5:00 PM", in the viewer's own locale and time zone.
 * Returns undefined for a missing or unreadable value so the copy can drop the time instead of
 * showing "Invalid Date".
 */
export function formatResetTime(resetsAt: string | undefined): string | undefined {
  if (!resetsAt) return undefined;
  const date = new Date(resetsAt);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** True once today's AI allowance is used up. A limit of zero or less counts as used up. */
export function isLimitReached(info: Pick<LimitsInfo, 'usedTokens' | 'dailyLimit'>): boolean {
  return info.usedTokens >= info.dailyLimit;
}

/**
 * How much of today's limit is used, as a whole percent rounded down and kept between 0 and 100.
 * Rounded down so the line never says 100% while the person can still make a call.
 */
export function usedPercent(info: Pick<LimitsInfo, 'usedTokens' | 'dailyLimit'>): number {
  if (info.dailyLimit <= 0) return 100;
  const percent = Math.floor((info.usedTokens * 100) / info.dailyLimit);
  return Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
}
