import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import type { LimitsInfo } from '../types';
import { colors, fonts } from './theme';

// en-US so 12400 always reads "12,400" no matter the viewer's locale; the copy is US English.
const formatCount = (n: number): string => new Intl.NumberFormat('en-US').format(n);

function isLimitsInfo(v: unknown): v is LimitsInfo {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return typeof s.aiOn === 'boolean' && typeof s.usedTokens === 'number' && typeof s.dailyLimit === 'number';
}

/** "AI used today: 12,400 of 150,000 sample tokens. Resets at midnight UTC." (design section 3). Reads `kit.limits`; renders nothing when AI is off. */
export function LimitsLine() {
  // undefined = still loading, null = nothing to show (AI off, or the lookup failed).
  const [limits, setLimits] = useState<LimitsInfo | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    invoke('kit.limits')
      .then((info: unknown) => {
        if (cancelled) return;
        if (!isLimitsInfo(info)) throw new Error('kit.limits returned an unexpected shape');
        setLimits(info.aiOn ? info : null);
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

  return (
    <p style={{ margin: 0, font: fonts.small, color: colors.textSubtle }} data-testid="kit-limits-line">
      {`AI used today: ${formatCount(limits.usedTokens)} of ${formatCount(limits.dailyLimit)} sample tokens. Resets at midnight UTC.`}
    </p>
  );
}
