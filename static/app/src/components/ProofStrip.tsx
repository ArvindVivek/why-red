import { useId, useState } from 'react';
import TooltipModule from '@atlaskit/tooltip';
import ChevronDownModule from '@atlaskit/icon/core/chevron-down';
import ChevronRightModule from '@atlaskit/icon/core/chevron-right';
import ClockIconModule from '@atlaskit/icon/core/clock';
import HelpIconModule from '@atlaskit/icon/core/question-circle';
import type { EvalView, Overview } from '../../../../src/resolverContracts';
import { unwrapDefault } from '../theme';

const Tooltip = unwrapDefault(TooltipModule);
const ChevronDown = unwrapDefault(ChevronDownModule);
const ChevronRight = unwrapDefault(ChevronRightModule);
const ClockIcon = unwrapDefault(ClockIconModule);
const HelpIcon = unwrapDefault(HelpIconModule);

/** Design 8: shown always, never behind "How we measured". It is honest about the limit of the hold-out. */
export const DISCLOSURE = 'We chose the hold-out causes; the rules were frozen before any of its logs existed.';

/** The two scoring words, in plain English at first contact (the eval scores pairs of failures, design 8). */
export const SCORE_HELP = 'Precision: of the failures we grouped together, how many truly share a cause. '
  + 'Recall: of the failures that truly share a cause, how many we grouped together. 1.00 is a perfect score.';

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

/**
 * Why the hold-out line has no score yet, so the gap reads as planned and not as broken: it waits for the freeze, and
 * after the freeze it waits for someone to load the hold-out week on this site. Null once it is scored.
 */
export function holdOutWait(evals: Overview['evals']): string | null {
  if (evals.weekB) return null;
  return evals.weekA?.frozen
    ? 'Load the hold-out week under Setup to score it on this site.'
    : 'It is scored once, after the rules are frozen.';
}

/** A proof line as its label ("Tuning week (A):") and the rest, so the label can carry the weight. */
function Line({ text, week = false, children }: { text: string; week?: boolean; children?: React.ReactNode }) {
  const cut = text.indexOf(': ');
  const label = cut < 0 ? '' : text.slice(0, cut + 1);
  const rest = cut < 0 ? text : text.slice(cut + 1);
  return (
    <li className={week ? 'sc-proof-week' : undefined}>
      {label ? <strong>{label}</strong> : null}{rest}
      {children}
    </li>
  );
}

function PerCause({ title, view }: { title: string; view: EvalView }) {
  return (
    <div className="sc-stack">
      <h4 className="sc-label" style={{ margin: 0 }}>{title}</h4>
      <table style={{ width: '100%', borderCollapse: 'collapse', font: 'inherit', margin: 0 }}>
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
  const [tuning, holdOut, wrong, aiLine] = proofLines(evals, ai);
  const wait = holdOutWait(evals);
  return (
    <section className="sc-card" aria-labelledby={`${id}-t`} data-testid="proof-strip">
      <div className="sc-row" style={{ gap: 4, marginBottom: 8 }}>
        <h2 id={`${id}-t`} className="sc-section-title" style={{ marginBottom: 0 }}>Proof</h2>
        <Tooltip content={SCORE_HELP}>
          <button type="button" className="sc-help" aria-label="What do precision and recall mean?"><HelpIcon label="" /></button>
        </Tooltip>
      </div>
      <ul className="sc-proof">
        <Line text={tuning ?? ''} week />
        <Line text={holdOut ?? ''} week>
          {wait ? (
            <span className="sc-proof-why" data-testid="hold-out-wait">
              <span aria-hidden="true" style={{ display: 'inline-flex' }}><ClockIcon label="" size="small" /></span>
              {wait}
            </span>
          ) : null}
        </Line>
        <Line text={wrong ?? ''} />
        <Line text={aiLine ?? ''} />
      </ul>
      <p className="sc-sub" style={{ marginTop: 8 }}>{DISCLOSURE}</p>
      <button type="button" className="sc-toggle" style={{ marginTop: 8 }} aria-expanded={open} aria-controls={`${id}-d`} onClick={() => setOpen(!open)}>
        <span aria-hidden="true" style={{ display: 'inline-flex' }}>{open ? <ChevronDown label="" /> : <ChevronRight label="" />}</span>
        How we measured
      </button>
      {open ? (
        <div id={`${id}-d`} className="sc-stack" style={{ marginTop: 8, gap: 16 }}>
          <p className="sc-sub">{SCORE_HELP}</p>
          {evals.weekA ? <PerCause title="Tuning week (A)" view={evals.weekA} /> : null}
          {evals.weekB ? <PerCause title="Hold-out week (B)" view={evals.weekB} /> : null}
          {!evals.weekA && !evals.weekB ? <p className="sc-sub">Nothing has been scored on this site yet.</p> : null}
        </div>
      ) : null}
    </section>
  );
}
