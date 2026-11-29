import { useId, useState } from 'react';
import ChevronDownModule from '@atlaskit/icon/core/chevron-down';
import ChevronRightModule from '@atlaskit/icon/core/chevron-right';
import type { EvalView, Overview } from '../../../../src/resolverContracts';
import { unwrapDefault } from '../theme';

const ChevronDown = unwrapDefault(ChevronDownModule);
const ChevronRight = unwrapDefault(ChevronRightModule);

/** Design 8: shown always, never behind "How we measured". It is honest about the limit of the hold-out. */
export const DISCLOSURE = 'We chose the hold-out causes; the rules were frozen before any of its logs existed.';

const score = (n: number): string => n.toFixed(2);

/** The four proof lines, with the exact wording from design 8. */
export function proofLines(evals: Overview['evals'], ai: Overview['ai']): string[] {
  const { weekA, weekB } = evals;
  const wrong = (weekA?.wrongNotYours ?? 0) + (weekB?.wrongNotYours ?? 0);
  return [
    weekA
      ? `Tuning week (A): precision ${score(weekA.precision)}, recall ${score(weekA.recall)}, ${weekA.causesFound} of ${weekA.causesTotal} causes.`
      : 'Tuning week (A): not scored yet.',
    weekB
      ? `Hold-out week (B), never tuned on: precision ${score(weekB.precision)}, recall ${score(weekB.recall)}, ${weekB.causesFound} of ${weekB.causesTotal} causes.`
      : 'Hold-out week (B), never tuned on: not scored yet.',
    weekA || weekB ? `Wrong 'Not your change': ${wrong}.` : "Wrong 'Not your change': not scored yet.",
    `AI: ${ai.calls} calls, $${ai.costUsd.toFixed(3)}.`,
  ];
}

function PerCause({ title, view }: { title: string; view: EvalView }) {
  return (
    <div className="sc-stack">
      <h4 className="sc-label" style={{ margin: 0 }}>{title}</h4>
      <table style={{ width: '100%', borderCollapse: 'collapse', font: 'inherit' }}>
        <thead>
          <tr className="sc-sub">
            <th scope="col" style={{ textAlign: 'left', fontWeight: 600, paddingBottom: 4 }}>Real cause</th>
            <th scope="col" style={{ textAlign: 'right', fontWeight: 600, paddingBottom: 4 }}>Failures</th>
            <th scope="col" style={{ textAlign: 'right', fontWeight: 600, paddingBottom: 4 }}>Found cleanly</th>
          </tr>
        </thead>
        <tbody>
          {view.perCause.map((r) => (
            <tr key={r.trueCause} className="sc-p">
              <td style={{ padding: '2px 8px 2px 0' }}>{r.trueCause}</td>
              <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.failures}</td>
              <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{Math.round(r.purity * 100)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sc-sub">
        Rules version <span className="sc-code">{view.rulesHash}</span>{view.frozen ? ', frozen' : ', still being tuned'}.
        {view.onSite ? ` Scored on this site at ${view.ranAt.slice(11, 16)} UTC.` : ''}
      </p>
    </div>
  );
}

export function ProofStrip({ evals, ai }: { evals: Overview['evals']; ai: Overview['ai'] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const lines = proofLines(evals, ai);
  return (
    <section className="sc-card" aria-labelledby={`${id}-t`} data-testid="proof-strip">
      <h2 id={`${id}-t`} className="sc-section-title">Proof</h2>
      <ul className="sc-stack" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {lines.map((l) => <li key={l} className="sc-p">{l}</li>)}
      </ul>
      <p className="sc-sub" style={{ marginTop: 8 }}>{DISCLOSURE}</p>
      <button type="button" className="sc-toggle" style={{ marginTop: 8 }} aria-expanded={open} aria-controls={`${id}-d`} onClick={() => setOpen(!open)}>
        <span aria-hidden="true" style={{ display: 'inline-flex' }}>{open ? <ChevronDown label="" /> : <ChevronRight label="" />}</span>
        How we measured
      </button>
      {open ? (
        <div id={`${id}-d`} className="sc-stack" style={{ marginTop: 8, gap: 16 }}>
          {evals.weekA ? <PerCause title="Tuning week (A)" view={evals.weekA} /> : null}
          {evals.weekB ? <PerCause title="Hold-out week (B)" view={evals.weekB} /> : null}
          {!evals.weekA && !evals.weekB ? <p className="sc-sub">Nothing has been scored on this site yet.</p> : null}
        </div>
      ) : null}
    </section>
  );
}
