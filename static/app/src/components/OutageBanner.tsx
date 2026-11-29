import WarningIconModule from '@atlaskit/icon/core/status-warning';
import type { Overview } from '../../../../src/resolverContracts';
import { colors, unwrapDefault } from '../theme';
import { InlineCode } from './CauseCard';

const WarningIcon = unwrapDefault(WarningIconModule);

export const SIMULATED_NOTE = 'Simulated for the demo.';

/** Shown only while an outside-outage cause was active in the last 24 hours of event time (design 1.2). */
export function OutageBanner({ banner }: { banner: NonNullable<Overview['banner']> }) {
  return (
    <div className="sc-banner" role="status" data-testid="outage-banner">
      <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}><WarningIcon label="" color={colors.iconWarning} /></span>
      <p className="sc-p" style={{ margin: 0 }}>
        <InlineCode text={banner.text} />
        {banner.simulated ? <> <strong>{SIMULATED_NOTE}</strong></> : null}
      </p>
    </div>
  );
}
