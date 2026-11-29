import { useId, useState } from 'react';
import ButtonModule from '@atlaskit/button/new';
import TextAreaModule from '@atlaskit/textarea';
import type { PatternClass } from '../../../../src/contracts';
import type { CheckLogResult } from '../../../../src/resolverContracts';
import { invoke, reportError } from '../api';
import { unwrapDefault } from '../theme';
import { InlineCode } from './CauseCard';

const Button = unwrapDefault(ButtonModule);
const TextArea = unwrapDefault(TextAreaModule);

/** Design 1.2: the paste cap. The resolver enforces it too; this keeps a too-big paste from being sent at all. */
export const MAX_LOG_BYTES = 64 * 1024;

const CLASS_NAMES: Record<PatternClass, string> = {
  network: 'Network problem', rate_limit: 'Rate limit', missing_tool: 'Missing tool', assertion: 'Failed check',
  exception: 'Crash', timeout: 'Timeout', lock: 'Lock conflict', oom: 'Out of memory', compile: 'Build error',
  port: 'Port in use', dependency: 'Dependency problem', other: 'Other',
};

const byteLength = (s: string): number => new TextEncoder().encode(s).length;

export interface PasteBoxProps {
  /** Replaceable in tests; the default calls the resolver. */
  check?: (text: string) => Promise<CheckLogResult>;
}

export function PasteBox({ check = (text) => invoke<CheckLogResult>('checkLog', { text }) }: PasteBoxProps) {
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
    <section className="sc-card" aria-labelledby={`${id}-t`} data-testid="paste-box">
      <h2 id={`${id}-t`} className="sc-section-title">Check a log</h2>
      <p className="sc-sub" style={{ marginBottom: 8 }}>Paste a failed build log. Nothing is saved and nothing is sent to Jira.</p>
      <TextArea
        aria-label="Failed build log"
        placeholder="Paste the end of a failed build log here"
        minimumRows={5}
        maxHeight="240px"
        resize="vertical"
        value={text}
        onChange={(e) => { setText(e.currentTarget.value); setResult(null); }}
      />
      <div className="sc-row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
        <Button appearance="primary" isDisabled={busy || text.trim() === '' || tooBig} onClick={() => { void run(); }}>
          {busy ? 'Checking' : 'Check'}
        </Button>
        <span className="sc-sub" style={tooBig ? { fontWeight: 600 } : undefined}>
          {`${Math.ceil(bytes / 1024)} KB of 64 KB`}
        </span>
      </div>
      {tooBig ? <p className="sc-note warn" style={{ marginTop: 8 }}>That log is over 64 KB. Paste the last part of it, where the error is.</p> : null}
      {failed ? <p className="sc-note warn" style={{ marginTop: 8 }} role="alert">We could not check that log. Try again.</p> : null}
      {result ? <Result r={result} /> : null}
    </section>
  );
}

function Result({ r }: { r: CheckLogResult }) {
  if (!r.errorLine) return <p className="sc-note" style={{ marginTop: 8 }} role="status">{r.note}</p>;
  return (
    <div className="sc-stack" style={{ marginTop: 12 }} role="status" data-testid="check-result">
      <span className="sc-label">Error line</span>
      <pre className="sc-pre" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.errorLine}</pre>
      <p className="sc-p">Kind of error: {CLASS_NAMES[r.patternClass]}</p>
      <p className="sc-sub">Signature: <span className="sc-code">{r.signatureHash}</span></p>
      <p className="sc-p" style={{ fontWeight: 600 }}>
        {r.match ? <>Matches: <InlineCode text={r.match.title} /></> : 'New cause'}
      </p>
      {r.aiTitle ? <p className="sc-p">Suggested title: {r.aiTitle}</p> : null}
      <p className="sc-sub">{r.note}</p>
    </div>
  );
}
