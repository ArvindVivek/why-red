import { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell, EmptyState, ErrorState, SampleLimitReached } from '@kit/ui';
import { BRAND } from '../../../src/brand';
import type { Overview, SetupView } from '../../../src/resolverContracts';
import { invoke, reportError } from './api';
import { measureLayout, readLayout, readSeen, writeLayout } from './layoutMemory';
import { PAGE_CSS, SHELL_PADDING, useAccent } from './theme';
import { CiCard } from './components/CiCard';
import { CollapseSlot } from './components/CollapseSlot';
import { ConnectCard } from './components/ConnectCard';
import { CountStrip } from './components/CountStrip';
import { GettingStarted } from './components/GettingStarted';
import { OutageBanner } from './components/OutageBanner';
import { expectsPinned, MainSkeleton, PinnedSkeleton, ProofSkeleton, SetupSkeleton } from './components/PageSkeleton';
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

const isEmpty = (o: Overview): boolean => o.source === 'none' && o.causes.length === 0 && o.counts.redBuilds === 0;

export function App() {
  const accent = useAccent();
  const [overview, reloadOverview] = useRemote<Overview>('getOverview');
  const [setup, reloadSetup] = useRemote<SetupView>('getSetup');
  const [limits] = useRemote<Limits>('kit.limits');
  // The empty page has two sets of sample buttons (the empty state and Setup); one lock covers both.
  const [sampleRunning, setSampleRunning] = useState(false);
  const [progressSlot, setProgressSlot] = useState<HTMLElement | null>(null);
  const [ciRequest, setCiRequest] = useState(0);
  const mainRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);

  useEffect(() => { document.title = BRAND.displayName; }, []);

  // Each time new answers are on the page, note its shape for the next visit's placeholder (layoutMemory.ts).
  useEffect(() => {
    if (!mainRef.current || overview.status !== 'ready') return;
    const pinned = overview.data.connection.connected ? null : railRef.current?.firstElementChild ?? null;
    writeLayout(window.innerWidth, measureLayout(mainRef.current, pinned));
  }, [overview, limits]);

  const refresh = (): void => reloadOverview(true);

  // The limits answer decides whether a notice shows, and the setup answer whether the sample buttons are enabled,
  // so the skeleton waits for both (no layout jump, no buttons that unlock a moment later).
  const loading = overview.status === 'loading' || limits.status === 'loading' || setup.status === 'loading';

  let body;
  if (!loading && overview.status === 'error') {
    body = <ErrorState title="Could not load causes. Try again." onRetry={() => reloadOverview()} />;
  } else {
    const o = !loading && overview.status === 'ready' ? overview.data : null;
    const capped = limits.status === 'ready' && limits.data.aiOn && limits.data.usedTokens >= limits.data.dailyLimit;
    const isAdmin = setup.status === 'ready' && setup.data.isAdmin;
    // While loading: the shape seen at this window width, or failing that what the last page held at another width.
    const last = o === null ? readLayout(window.innerWidth) : null;
    const seen = o === null && !last ? readSeen() : null;
    const expectConnected = !expectsPinned(last, seen);
    body = (
      <div className="sc-page">
        {o === null ? <MainSkeleton layout={last} seen={seen} connected={expectConnected} /> : (
          <div className="sc-main" ref={mainRef}>
            {isEmpty(o) ? (
              <>
                {capped ? <SampleLimitReached /> : null}
                <div className="sc-card" style={{ padding: 0 }}>
                  <EmptyState
                    title="No builds yet"
                    body="Add one step to your CI, or load the sample week."
                    action={(
                      <SampleData hasSampleData={false} isAdmin={isAdmin} onChanged={refresh} layout="empty"
                        onGoToCi={() => setCiRequest((n) => n + 1)} locked={sampleRunning} onRunningChange={setSampleRunning} resume />
                    )}
                  />
                </div>
                <GettingStarted />
                {/* The one step to start, in the column with room for it. Setup takes it back once builds arrive. */}
                {setup.status === 'ready' ? <CiCard setup={setup.data} request={ciRequest} /> : null}
              </>
            ) : (
              <>
                {/* A running Load or Remove shows its progress here, above the numbers it is changing (SampleData). */}
                <div ref={setProgressSlot} className="sc-job-slot" />
                {/* The funnel leads, and notices sit under it: it is where the skeleton drew it, whatever else shows. */}
                <CountStrip counts={o.counts} source={o.source} hasSampleData={o.hasSampleData} />
                {capped ? <SampleLimitReached /> : null}
                {o.banner ? <OutageBanner banner={o.banner} /> : null}
                <CollapseSlot overview={o} />
              </>
            )}
          </div>
        )}
        {/* The rail keeps one child per slot in both states, so the log box is the same box before and after the
            data lands: it works while the rest loads, and text typed into it survives. */}
        <aside className="sc-rail" aria-label="Tools" ref={railRef}>
          {o === null ? <PinnedSkeleton layout={last} seen={seen} /> : o.connection.connected ? null : <ConnectCard connection={o.connection} />}
          <PasteBox issueFor={(id) => {
            // The card's link is already filtered to what this viewer may see; the log box shows no more than the card.
            const jira = o?.causes.find((c) => c.id === id)?.jira;
            return jira && 'key' in jira ? jira : null;
          }} />
          {o === null ? <ProofSkeleton /> : <ProofStrip evals={o.evals} ai={o.ai} />}
          {o === null ? <SetupSkeleton connected={expectConnected} /> : setup.status === 'ready' ? (
            <SetupPanel setup={setup.data} overview={o} onChanged={refresh} showCi={!isEmpty(o)} aiCapped={capped}
              sampleLocked={sampleRunning} onSampleRunning={setSampleRunning} resumeSample={!isEmpty(o)}
              progressSlot={isEmpty(o) ? null : progressSlot} />
          ) : (
            <div className="sc-card"><ErrorState align="left" title="Could not load setup. Try again." onRetry={() => reloadSetup()} /></div>
          )}
        </aside>
      </div>
    );
  }

  // Jira's page header already shows the app's name, so the shell's own title would say it twice.
  return <AppShell compact hideTitle accent={accent} title={BRAND.displayName} padding={SHELL_PADDING}><style>{PAGE_CSS}</style>{body}</AppShell>;
}
