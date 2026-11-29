import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import type { LimitsInfo } from '../types';
import { colors, fonts } from './theme';
import { formatResetTime, isLimitReached, usedPercent } from './format';
import { SampleLimitReached } from './SampleLimitReached';

export const AI_OFF_COPY = 'AI is turned off for this site.';

/** "AI used today: 12% of today's limit. Resets at 5:00 PM." The time is the viewer's local time. */
export function limitsLineCopy(info: LimitsInfo): string {
  const time = formatResetTime(info.resetsAt);
  return `AI used today: ${usedPercent(info)}% of today's limit.${time ? ` Resets at ${time}.` : ''}`;
}

function isLimitsInfo(v: unknown): v is LimitsInfo {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return typeof s.aiOn === 'boolean' && typeof s.usedTokens === 'number' && typeof s.dailyLimit === 'number';
}

export interface LimitsLineProps {
  /**
   * v0.1.1. What shows once today's limit is used up. `'message'` (the default) puts
   * `SampleLimitReached` in the line's place. `'line'` keeps the one plain line ("AI used today:
   * 100% of today's limit. Resets at ..."), for an app that shows its own limit message elsewhere
   * or has no room for the panel.
   */
  atLimit?: 'message' | 'line';
}

/**
 * One plain line about today's AI use, read from `kit.limits`:
 * - normal: "AI used today: N% of today's limit. Resets at <local time>."
 * - AI off: "AI is turned off for this site."
 * - limit used up: `SampleLimitReached` takes the line's place, so only one limit message ever shows.
 *   An app that mounts `LimitsLine` therefore does not also mount `SampleLimitReached`.
 *   With `atLimit="line"` the plain line stays instead.
 * - lookup failed: nothing (the detail goes to the console).
 */
export function LimitsLine({ atLimit = 'message' }: LimitsLineProps = {}) {
  // undefined = still loading, null = nothing to show (the lookup failed).
  const [limits, setLimits] = useState<LimitsInfo | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    invoke('kit.limits')
      .then((info: unknown) => {
        if (cancelled) return;
        if (!isLimitsInfo(info)) throw new Error('kit.limits returned an unexpected shape');
        setLimits(info);
      })
      .catch((e: unknown) => {
        console.error('[forge-agent-kit/ui] kit.limits failed', e);
        if (!cancelled) setLimits(null);
      });
    return () => { cancelled = true; };
  }, []);

  if (limits === undefined) {
    // Reserve the line's height while loading so the page below does not shift when the text lands.
    return <div aria-hidden="true" style={{ minHeight: 16 }} />;
  }
  if (limits === null) return null;
  if (atLimit !== 'line' && limits.aiOn && isLimitReached(limits)) return <SampleLimitReached resetsAt={limits.resetsAt} />;

  return (
    <p style={{ margin: 0, font: fonts.small, color: colors.textSubtle }} data-testid="kit-limits-line">
      {limits.aiOn ? limitsLineCopy(limits) : AI_OFF_COPY}
    </p>
  );
}
