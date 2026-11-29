import SuccessIconModule from '@atlaskit/icon/core/status-success';
import InfoIconModule from '@atlaskit/icon/core/status-information';
import { BRAND } from '../../../../src/brand';
import type { Overview } from '../../../../src/resolverContracts';
import { colors, unwrapDefault } from '../theme';

const SuccessIcon = unwrapDefault(SuccessIconModule);
const InfoIcon = unwrapDefault(InfoIconModule);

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
          <h2 className="sc-section-title" style={{ margin: 0 }}>Connect to turn on search</h2>
          <p className="sc-p">
            An org admin turns this on once: Atlassian Administration {'→'} Apps {'→'} Site {'→'} Connected apps {'→'} {BRAND.displayName}
            {' '}{'→'} Connections {'→'} Connect. Give it any nickname.
          </p>
          <p className="sc-p">Cause summaries become searchable by everyone on this site.</p>
          <p className="sc-sub">Everything else works without it. Causes wait in the queue and sync on Connect.</p>
        </div>
      </div>
    </section>
  );
}
