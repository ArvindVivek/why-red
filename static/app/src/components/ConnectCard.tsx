import SuccessIcon from '@atlaskit/icon/core/status-success';
import InfoIcon from '@atlaskit/icon/core/status-information';
import { BRAND } from '../../../../src/brand';
import type { Overview } from '../../../../src/resolverContracts';
import { colors } from '../theme';

// The unconnected card's words, shared with its loading placeholder so the placeholder wraps where the card will.
export const CONNECT_TITLE = 'Connect to turn on search';
export const CONNECT_STEPS = `An org admin turns this on once: Atlassian Administration → Apps → Site → Connected apps → ${BRAND.displayName} → Connections → Connect. Give it any nickname.`;
export const CONNECT_WHAT = 'Cause summaries become searchable by everyone on this site.';
export const CONNECT_WITHOUT = 'Everything else works without it. Causes wait in the queue and sync on Connect.';

/** Design 6.6. Before a connection it is pinned at the top of the rail; after, it shows the sync count. */
export function ConnectCard({ connection, embedded = false }: { connection: Overview['connection']; embedded?: boolean }) {
  if (connection.connected) {
    return (
      <section className={embedded ? undefined : 'sc-card'} data-testid="connect-card" aria-label="Search in Rovo">
        <div className="sc-row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}><SuccessIcon label="" color={colors.iconSuccess} /></span>
          <div className="sc-stack">
            <p className="sc-p" style={{ fontWeight: 600 }}>Search in Rovo is on{connection.name ? `: ${connection.name}` : ''}</p>
            <p className="sc-sub">
              {connection.total === 0
                ? 'Causes appear here as they are found, and are searchable by everyone on this site.'
                : `${connection.synced} of ${connection.total} cause summaries are searchable by everyone on this site.`}
            </p>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="sc-card" data-testid="connect-card" aria-label="Connect to turn on search"
      style={{ borderColor: colors.iconInformation }}>
      <div className="sc-row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}><InfoIcon label="" color={colors.iconInformation} /></span>
        <div className="sc-stack" style={{ gap: 8 }}>
          <h2 className="sc-section-title" style={{ margin: 0 }}>{CONNECT_TITLE}</h2>
          <p className="sc-p">{CONNECT_STEPS}</p>
          <p className="sc-p">{CONNECT_WHAT}</p>
          <p className="sc-sub">{CONNECT_WITHOUT}</p>
        </div>
      </div>
    </section>
  );
}
