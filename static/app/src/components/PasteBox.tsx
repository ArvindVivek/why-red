import { useId, useState } from 'react';
import Button from '@atlaskit/button/new';
import TextArea from '@atlaskit/textarea';
import type { PatternClass } from '../../../../src/contracts';
import type { CheckLogResult } from '../../../../src/resolverContracts';
import ChevronDown from '@atlaskit/icon/core/chevron-down';
import ChevronRight from '@atlaskit/icon/core/chevron-right';
import { invoke, openLink, reportError } from '../api';
import { InlineCode } from './CauseCard';

/** Design 1.2: the paste cap. The resolver enforces it too; this keeps a too-big paste from being sent at all. */
export const MAX_LOG_BYTES = 64 * 1024;

const CLASS_NAMES: Record<PatternClass, string> = {
  network: 'Network problem', rate_limit: 'Rate limit', missing_tool: 'Missing tool', assertion: 'Failed check',
  exception: 'Crash', timeout: 'Timeout', lock: 'Lock conflict', oom: 'Out of memory', compile: 'Build error',
  port: 'Port in use', dependency: 'Dependency problem', other: 'Other',
};

const NEW_CAUSE = 'New cause';

const byteLength = (s: string): number => new TextEncoder().encode(s).length;

/**
 * How much of the 64 KB is used, rounded down so a small paste never reads as a full kilobyte: nothing pasted says
 * what fits, under 1 KB says so, then one decimal up to 10 KB and whole kilobytes after that.
 */
export function sizeLabel(bytes: number): string {
  if (bytes <= 0) return 'Up to 64 KB';
  if (bytes > MAX_LOG_BYTES) return 'Over 64 KB';
  if (bytes < 1024) return 'Less than 1 KB of 64 KB';
  const kb = bytes / 1024;
  return `${kb < 10 ? (Math.floor(kb * 10) / 10).toFixed(1) : Math.floor(kb)} KB of 64 KB`;
}

/** A matched cause's Jira issue, as the viewer may see it on the page; null when it has none or they may not. */
export type IssueFor = (causeId: string) => { key: string; url: string } | null;

export interface PasteBoxProps {
  /** Replaceable in tests; the default calls the resolver. */
  check?: (text: string) => Promise<CheckLogResult>;
  issueFor?: IssueFor;
}

export function PasteBox({ check = (text) => invoke<CheckLogResult>('checkLog', { text }), issueFor = () => null }: PasteBoxProps) {
  const id = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CheckLogResult | null>(null);
  const [failed, setFailed] = useState(false);
  const bytes = byteLength(text);
  const tooBig = bytes > MAX_LOG_BYTES;

  const run = async (): Promise<void> => {
    setBusy(true);
    setFailed(false);
    try {
      setResult(await check(text));
    } catch (e) {
      reportError('checkLog', e);
      setResult(null);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sc-card sc-paste" aria-labelledby={`${id}-t`} data-testid="paste-box">
      <h2 id={`${id}-t`} className="sc-section-title" style={{ marginBottom: 4 }}>Check a log</h2>
      <p className="sc-sub" style={{ marginBottom: 8 }}>Paste a failed build log. Nothing is saved and nothing is sent to Jira.</p>
      <TextArea
        aria-label="Failed build log"
        placeholder="The end of the log is enough"
        minimumRows={4}
        maxHeight="240px"
        resize="vertical"
        isMonospaced
        value={text}
        onChange={(e) => { setText(e.currentTarget.value); setResult(null); }}
      />
      <div className="sc-row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
        <Button appearance="primary" isDisabled={busy || text.trim() === '' || tooBig} onClick={() => { void run(); }}>
          {busy ? 'Checking' : 'Check'}
        </Button>
        <span className="sc-sub" style={tooBig ? { fontWeight: 600 } : undefined} data-testid="paste-size">{sizeLabel(bytes)}</span>
      </div>
      {tooBig ? <p className="sc-note warn" style={{ marginTop: 8 }}>That log is over 64 KB. Paste the last part of it, where the error is.</p> : null}
      {failed ? <p className="sc-note warn" style={{ marginTop: 8 }} role="alert">We could not check that log. Try again.</p> : null}
      {result ? <Result r={result} issue={result.match ? issueFor(result.match.causeId) : null} /> : null}
    </section>
  );
}

/** The answer first (a known cause or a new one), then the evidence it rests on. */
function Result({ r, issue }: { r: CheckLogResult; issue: { key: string; url: string } | null }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  if (!r.errorLine) return <p className="sc-note" style={{ marginTop: 8 }} role="status">{r.note}</p>;
  // The resolver's note for a new cause opens with "New cause." too; the headline already says it, so say it once.
  const repeat = `${NEW_CAUSE}. `;
  const note = !r.match && r.note.startsWith(repeat) ? r.note.slice(repeat.length) : r.note;
  return (
    <div className="sc-result" role="status" data-testid="check-result">
      <p className="sc-result-head">{r.match ? <>Matches: <InlineCode text={r.match.title} /></> : NEW_CAUSE}</p>
      {issue ? (
        <p className="sc-p" data-testid="check-issue">
          Already filed as Jira issue{' '}
          <a className="sc-link" href={issue.url} onClick={(e) => { e.preventDefault(); openLink(issue.url); }}>{issue.key}</a>
        </p>
      ) : null}
      {r.aiTitle ? <p className="sc-p">Suggested title: {r.aiTitle}</p> : null}
      <div className="sc-field">
        <span className="sc-label">Error line</span>
        <pre className="sc-pre">{r.errorLine}</pre>
      </div>
      <p className="sc-sub">Kind of error: {CLASS_NAMES[r.patternClass]}</p>
      <p className="sc-sub">{note}</p>
      {/* The fingerprint is for people comparing runs by hand; most readers never need the hex. */}
      <button type="button" className="sc-toggle" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen(!open)}>
        <span aria-hidden="true" style={{ display: 'inline-flex' }}>{open ? <ChevronDown label="" /> : <ChevronRight label="" />}</span>
        Details
      </button>
      {open ? (
        <p id={detailsId} className="sc-sub">Signature (the error&apos;s fingerprint): <span className="sc-code">{r.signatureHash}</span></p>
      ) : null}
    </div>
  );
}
