import { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell, EmptyState, ErrorState, LoadingState, SampleLimitReached } from '@kit/ui';
import { BRAND } from '../../../src/brand';
import type { Overview, SetupView } from '../../../src/resolverContracts';
import { invoke, reportError } from './api';
import { PAGE_CSS, useAccent } from './theme';
import { CollapseSlot } from './components/CollapseSlot';
import { ConnectCard } from './components/ConnectCard';
import { CountStrip } from './components/CountStrip';
import { OutageBanner } from './components/OutageBanner';
import { PasteBox } from './components/PasteBox';
import { ProofStrip } from './components/ProofStrip';
import { SampleData } from './components/SampleData';
import { SetupPanel } from './components/SetupPanel';

type Remote<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T };

/** Loads one resolver function. `reload(true)` refreshes in place; `reload()` goes back to the skeleton first. */
function useRemote<T>(name: string): [Remote<T>, (quiet?: boolean) => void] {
  const [state, setState] = useState<Remote<T>>({ status: 'loading' });
  const run = useRef(0);
  const load = useCallback((quiet = false) => {
    const mine = ++run.current;
    if (!quiet) setState({ status: 'loading' });
    invoke<T>(name)
      .then((data) => { if (mine === run.current) setState({ status: 'ready', data }); })
      .catch((e: unknown) => {
        reportError(name, e);
        // A failed quiet refresh keeps what is on screen; a failed first load shows the themed error.
        if (mine === run.current && !quiet) setState({ status: 'error' });
      });
  }, [name]);
  useEffect(() => { load(); }, [load]);
  return [state, load];
}

interface Limits { aiOn: boolean; usedTokens: number; dailyLimit: number }

function PageSkeleton() {
  return (
    <div className="sc-page" data-testid="page-skeleton">
      <div className="sc-main">
        <div className="sc-card"><LoadingState layout="detail" rows={2} /></div>
        <LoadingState layout="list" rows={4} />
      </div>
      <div className="sc-rail">
        <div className="sc-card"><LoadingState layout="detail" rows={5} /></div>
        <div className="sc-card"><LoadingState layout="detail" rows={3} /></div>
      </div>
    </div>
  );
}

const isEmpty = (o: Overview): boolean => o.source === 'none' && o.causes.length === 0 && o.counts.redBuilds === 0;

export function App() {
  const accent = useAccent();
  const [overview, reloadOverview] = useRemote<Overview>('getOverview');
  const [setup, reloadSetup] = useRemote<SetupView>('getSetup');
  const [limits] = useRemote<Limits>('kit.limits');

  useEffect(() => { document.title = BRAND.displayName; }, []);

  const goToCi = (): void => document.getElementById('sc-ci')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const refresh = (): void => reloadOverview(true);

  let body;
  // The limits answer decides whether a notice sits above the counts, and the setup answer whether the sample
  // buttons are enabled, so the skeleton waits for both (no layout jump, no buttons that unlock a moment later).
  if (overview.status === 'loading' || limits.status === 'loading' || setup.status === 'loading') {
    body = <PageSkeleton />;
  } else if (overview.status === 'error') {
    body = <ErrorState title="Could not load causes. Try again." onRetry={() => reloadOverview()} />;
  } else {
    const o = overview.data;
    const capped = limits.status === 'ready' && limits.data.aiOn && limits.data.usedTokens >= limits.data.dailyLimit;
    body = (
      <div className="sc-page">
        <div className="sc-main">
          {capped ? <SampleLimitReached /> : null}
          {isEmpty(o) ? (
            <EmptyState
              title="No builds yet"
              body="Add one step to your CI, or load the sample week."
              action={<SampleData hasSampleData={false} isAdmin={setup.status === 'ready' && setup.data.isAdmin} onChanged={refresh} layout="empty" onGoToCi={goToCi} />}
            />
          ) : (
            <>
              {o.banner ? <OutageBanner banner={o.banner} /> : null}
              <CountStrip counts={o.counts} />
              <CollapseSlot overview={o} />
            </>
          )}
        </div>
        <aside className="sc-rail" aria-label="Tools">
          {o.connection.connected ? null : <ConnectCard connection={o.connection} />}
          <PasteBox />
          <ProofStrip evals={o.evals} ai={o.ai} />
          {setup.status === 'ready' ? (
            <SetupPanel setup={setup.data} overview={o} onChanged={refresh} />
          ) : setup.status === 'error' ? (
            <div className="sc-card"><ErrorState title="Could not load setup. Try again." onRetry={() => reloadSetup()} /></div>
          ) : (
            <div className="sc-card"><LoadingState layout="detail" rows={5} /></div>
          )}
        </aside>
      </div>
    );
  }

  return <AppShell accent={accent} title={BRAND.displayName}><style>{PAGE_CSS}</style>{body}</AppShell>;
}
