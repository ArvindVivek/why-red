// Local stand-in for the kit's UI parts (props from the kit contract C14). On Dec 1 the real kit replaces this file
// through the `@kit/ui` alias (tsconfig.ui.json paths, vite.config.ts); the page imports kit parts only as '@kit/ui'.
// Every color is an Atlaskit token, no component shows raw error text, and icons come from @atlaskit/icon.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme';
import ButtonModule from '@atlaskit/button/new';
import ErrorIconModule from '@atlaskit/icon/core/status-error';
import InfoIconModule from '@atlaskit/icon/core/status-information';
import SuccessIconModule from '@atlaskit/icon/core/status-success';
import { enableForgeTheme, inForge, invoke, reportError } from '../api';
import { ACCENT_VAR, colors, fonts, panel, space, unwrapDefault, useReducedMotion, PAGE_CSS } from '../theme';

const Button = unwrapDefault(ButtonModule);
const ErrorIcon = unwrapDefault(ErrorIconModule);
const InfoIcon = unwrapDefault(InfoIconModule);
const SuccessIcon = unwrapDefault(SuccessIconModule);

export interface AppShellProps { accent: string; title: string; actions?: ReactNode; children?: ReactNode }

/** Page frame: accent mark, title row with optional actions, then the content. Turns on the Atlaskit theme. */
export function AppShell({ accent, title, actions, children }: AppShellProps) {
  useEffect(() => {
    if (inForge()) {
      enableForgeTheme().catch((e: unknown) => reportError('theme', e));
    } else {
      // Outside Forge nothing enables the theme, so do what view.theme.enable() does: light and dark by system setting.
      setGlobalTheme({ colorMode: 'auto', light: 'light', dark: 'dark', spacing: 'spacing', typography: 'typography' }).catch((e: unknown) => reportError('theme', e));
    }
  }, []);
  const root = {
    [ACCENT_VAR]: accent, boxSizing: 'border-box', minHeight: '100vh', padding: space.s300,
    background: colors.surface, color: colors.text, font: fonts.body,
  } as CSSProperties;
  return (
    <div style={root} data-testid="kit-app-shell">
      <style>{PAGE_CSS}</style>
      <header style={{ maxWidth: 1240, margin: `0 auto ${space.s300}` }}>
        <div aria-hidden="true" style={{ width: 32, height: 4, borderRadius: 2, background: `var(${ACCENT_VAR})`, marginBottom: space.s150 }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space.s200, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0, font: fonts.heading, color: colors.text }}>{title}</h1>
          {actions ? <div style={{ display: 'flex', alignItems: 'center', gap: space.s100 }}>{actions}</div> : null}
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}

export type ListLayout = 'list' | 'table' | 'cards' | 'detail';
export interface LoadingStateProps { layout: ListLayout; rows: number }

const WIDTHS = ['92%', '78%', '85%', '64%', '90%', '72%'];
const bar = (w: string | number, h: number): CSSProperties => ({ width: w, height: h });

/** A skeleton in the shape of the final layout, so nothing jumps when the data arrives. */
export function LoadingState({ layout, rows }: LoadingStateProps) {
  const items = Array.from({ length: Math.max(0, Math.floor(rows)) }, (_, i) => i);
  const frame: CSSProperties = layout === 'cards'
    ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: space.s200 }
    : { display: 'flex', flexDirection: 'column', gap: space.s200 };
  return (
    <div role="status" aria-busy="true" aria-label="Loading" style={frame} data-layout={layout}>
      {items.map((i) => (
        <div key={i} data-testid="kit-skeleton-row" style={{ display: 'flex', flexDirection: 'column', gap: space.s100 }}>
          <div className="sc-skel" style={bar('55%', 16)} />
          <div className="sc-skel" style={bar(WIDTHS[i % WIDTHS.length] ?? '80%', 12)} />
          {layout === 'cards' || layout === 'table' ? <div className="sc-skel" style={bar('40%', 12)} /> : null}
        </div>
      ))}
    </div>
  );
}

export interface EmptyStateProps { title: string; body: string; action?: ReactNode }

export function EmptyState({ title, body, action }: EmptyStateProps) {
  return (
    <div style={{ ...panel, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: space.s100, padding: space.s400 }} data-testid="kit-empty-state">
      <h2 style={{ margin: 0, font: fonts.headingSmall, color: colors.text }}>{title}</h2>
      <p style={{ margin: 0, font: fonts.body, color: colors.textSubtle, maxWidth: 480 }}>{body}</p>
      {action ? <div style={{ marginTop: space.s100 }}>{action}</div> : null}
    </div>
  );
}

export interface ErrorStateProps { title?: string; onRetry: () => void }

const DEFAULT_ERROR_TITLE = 'Something went wrong. Try again.';

/** Never shows raw error text: log the real error first, then render this. */
export function ErrorState({ title, onRetry }: ErrorStateProps) {
  const plain = typeof title === 'string' && title.trim() !== '' && title.length <= 120 && !/[\r\n]/.test(title);
  return (
    <div role="alert" style={{ ...panel, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: space.s150, padding: space.s400 }} data-testid="kit-error-state">
      <span aria-hidden="true" style={{ display: 'inline-flex' }}><ErrorIcon label="" color={colors.iconDanger} /></span>
      <p style={{ margin: 0, font: fonts.headingSmall, color: colors.text }}>{plain ? title : DEFAULT_ERROR_TITLE}</p>
      <Button appearance="primary" onClick={() => onRetry()}>Try again</Button>
    </div>
  );
}

export const SAMPLE_LIMIT_COPY = 'AI titles paused until tomorrow. Everything else still works.';

export function SampleLimitReached() {
  return (
    <div role="status" style={{ ...panel, display: 'flex', alignItems: 'flex-start', gap: space.s150 }} data-testid="kit-sample-limit">
      <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}><InfoIcon label="" color={colors.iconInformation} /></span>
      <p style={{ margin: 0, font: fonts.body, color: colors.text }}>{SAMPLE_LIMIT_COPY}</p>
    </div>
  );
}

interface LimitsInfo { aiOn: boolean; usedTokens: number; dailyLimit: number; resetsAt?: string }
const formatCount = (n: number): string => new Intl.NumberFormat('en-US').format(n);

/** "AI used today: 12,400 of 150,000 sample tokens". Renders nothing when AI is off. */
export function LimitsLine() {
  const [limits, setLimits] = useState<LimitsInfo | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    invoke<LimitsInfo>('kit.limits')
      .then((info) => { if (!cancelled) setLimits(info.aiOn ? info : null); })
      .catch((e: unknown) => { reportError('kit.limits', e); if (!cancelled) setLimits(null); });
    return () => { cancelled = true; };
  }, []);
  if (limits === undefined) return <div aria-hidden="true" style={{ minHeight: 16 }} />;
  if (limits === null) return null;
  return (
    <p className="sc-sub" data-testid="kit-limits-line">
      {`AI used today: ${formatCount(limits.usedTokens)} of ${formatCount(limits.dailyLimit)} sample tokens`}
    </p>
  );
}

interface JobStatus { status: 'queued' | 'running' | 'done' | 'failed'; step: number; total: number; message: string }
export interface JobProgressProps { jobId: string; onDone: (status: 'done' | 'failed') => void }

const POLL_MS = 1500;
const POLL_SLOW_MS = 5000;
const POLL_SLOW_AFTER_MS = 60_000;
const LOST_MESSAGE = 'We lost touch with this task. Please try again.';

/** Message, "Step N of M" and a bar for a background job. Polls `kit.getJob`. */
export function JobProgress({ jobId, onDone }: JobProgressProps) {
  const [status, setStatus] = useState<JobStatus | null>(null);
  const [lost, setLost] = useState(false);
  const reduced = useReducedMotion();
  const doneRef = useRef(onDone);
  useEffect(() => { doneRef.current = onDone; });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    let misses = 0;
    const poll = async (): Promise<void> => {
      try {
        const s = await invoke<JobStatus>('kit.getJob', { jobId });
        if (cancelled) return;
        misses = 0;
        setStatus(s);
        if (s.status === 'done' || s.status === 'failed') { doneRef.current(s.status); return; }
      } catch (e) {
        reportError('kit.getJob', e);
        if (cancelled) return;
        if (++misses >= 3) { setLost(true); doneRef.current('failed'); return; }
      }
      timer = setTimeout(() => { void poll(); }, Date.now() - startedAt > POLL_SLOW_AFTER_MS ? POLL_SLOW_MS : POLL_MS);
    };
    void poll();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [jobId]);

  const failed = lost || status?.status === 'failed';
  const done = status?.status === 'done';
  const fraction = done ? 1 : status && status.total > 0 && status.step > 0 ? Math.min(1, (status.step - 0.5) / status.total) : 0;
  const message = lost ? LOST_MESSAGE : status?.message || 'Getting started';
  return (
    <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: space.s100 }} data-testid="kit-job-progress">
      <div style={{ display: 'flex', alignItems: 'center', gap: space.s100 }}>
        {done ? <span aria-hidden="true" style={{ display: 'inline-flex' }}><SuccessIcon label="" color={colors.iconSuccess} /></span> : null}
        {failed ? <span aria-hidden="true" style={{ display: 'inline-flex' }}><ErrorIcon label="" color={colors.iconDanger} /></span> : null}
        <div role="status" aria-live="polite" style={{ font: fonts.headingXsmall, color: colors.text }}>{message}</div>
      </div>
      {failed ? null : (
        <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}
          style={{ height: 6, borderRadius: 3, background: colors.neutral, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${fraction * 100}%`, background: `var(${ACCENT_VAR})`, transition: reduced ? 'none' : 'width 600ms ease-out' }} />
        </div>
      )}
    </div>
  );
}
