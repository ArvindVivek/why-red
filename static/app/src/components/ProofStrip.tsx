import { useId, useState } from 'react';
import Tooltip from '@atlaskit/tooltip';
import ChevronDown from '@atlaskit/icon/core/chevron-down';
import ChevronRight from '@atlaskit/icon/core/chevron-right';
import ClockIcon from '@atlaskit/icon/core/clock';
import HelpIcon from '@atlaskit/icon/core/question-circle';
import type { EvalView, Overview } from '../../../../src/resolverContracts';

/** Design 8: shown always, never behind "How we measured". It is honest about the limit of the hold-out. */
export const DISCLOSURE = 'We chose the hold-out causes; the rules were frozen before any of its logs existed.';

// The two scoring words, each in one plain line (the eval scores pairs of failures, design 8). The panel leads with
// plain counts, so these and the exact scores sit one step away: on the help button and under "How we measured".
const PRECISION_MEANS = 'of the failures we grouped together, how many truly share a cause.';
const RECALL_MEANS = 'of the failures that truly share a cause, how many we grouped together.';
const PERFECT = '1.00 is a perfect score.';
export const SCORE_HELP = `Precision: ${PRECISION_MEANS} Recall: ${RECALL_MEANS} ${PERFECT}`;

/** What the panel's two plain counts mean. The 80% is FOUND_SHARE and FOUND_PURITY in src/eval/score.ts (design 8). */
export const COUNT_HELP = 'A real cause counts as found when one of our groups holds at least 80% of its failures, '
  + 'and at least 80% of that group is that cause. A wrong grouping is a group that mixes failures from more than one real cause.';

const score = (n: number): string => n.toFixed(2);

// A score that came through JSON on its way here can sit a hair under 1; anything closer than this is a clean 1.
const CLEAN = 1 - 1e-9;

/**
 * How many groups mix failures from more than one real cause. Each per-cause row names the group that holds most of
 * that cause and how much of the group is that cause, so a row under 100% is a mixed group. A precision under 1 with
 * no such row means a smaller group is mixed, and the count is then 1, never a false 0.
 */
export function wrongGroupings(view: EvalView): number {
  const mixed = new Set(view.perCause.filter((r) => r.purity < CLEAN).map((r) => r.predicted));
  return Math.max(mixed.size, view.precision < CLEAN ? 1 : 0);
}

/** A week's result in plain counts: "Found 6 of 6 real causes, 0 wrong groupings." */
function plainScore(view: EvalView): string {
  const wrong = wrongGroupings(view);
  return `Found ${view.causesFound} of ${view.causesTotal} real causes, ${wrong} wrong ${wrong === 1 ? 'grouping' : 'groupings'}.`;
}

/** The four proof lines, with the exact wording from design 8. */
export function proofLines(evals: Overview['evals'], ai: Overview['ai']): string[] {
  const { weekA, weekB } = evals;
  const wrong = (weekA?.wrongNotYours ?? 0) + (weekB?.wrongNotYours ?? 0);
  return [
    `Sample week (rules tuned on it): ${weekA ? plainScore(weekA) : 'Not scored yet.'}`,
    `New week (rules never saw it): ${weekB ? plainScore(weekB) : 'Not scored yet.'}`,
    weekA || weekB ? `Wrong 'Not your change': ${wrong}.` : "Wrong 'Not your change': not scored yet.",
    `AI: ${ai.calls} calls, $${ai.costUsd.toFixed(3)}.`,
  ];
}

/** One week's exact scores: "Precision 1.00, recall 1.00." */
export function exactScore(view: EvalView): string {
  return `Precision ${score(view.precision)}, recall ${score(view.recall)}.`;
}

/**
 * The help button's lines: each scoring word with its number and its meaning. One scored week reads "Precision 1.00:
 * ..."; two read "Precision 1.00 (sample week), 0.90 (new week): ..."; none gives the meanings alone.
 */
export function scoreHelp(evals: Overview['evals']): string[] {
  const weeks = [{ name: 'sample week', view: evals.weekA }, { name: 'new week', view: evals.weekB }]
    .flatMap((w) => (w.view ? [{ name: w.name, view: w.view }] : []));
  if (weeks.length === 0) return [`Precision: ${PRECISION_MEANS}`, `Recall: ${RECALL_MEANS}`];
  const numbers = (pick: (v: EvalView) => number): string =>
    weeks.map((w) => (weeks.length === 1 ? score(pick(w.view)) : `${score(pick(w.view))} (${w.name})`)).join(', ');
  return [
    `Precision ${numbers((v) => v.precision)}: ${PRECISION_MEANS}`,
    `Recall ${numbers((v) => v.recall)}: ${RECALL_MEANS}`,
    PERFECT,
  ];
}

/**
 * Why the hold-out line has no score yet, so the gap reads as planned and not as broken: it waits for the freeze, and
 * after the freeze it waits for someone to load the hold-out week on this site. Null once it is scored.
 */
export function holdOutWait(evals: Overview['evals']): string | null {
  if (evals.weekB) return null;
  return evals.weekA?.frozen
    ? 'Score it on this site with "Load hold-out week" under Setup.'
    : 'It is scored once, after the rules are frozen.';
}

/** A proof line as its label ("Sample week (rules tuned on it):") and the rest, so the label can carry the weight. */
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
      <p className="sc-p">{exactScore(view)}</p>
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
              {/* The label this cause has in the eval's answer key: an id, so it is set as code. */}
              <td style={{ padding: '2px 8px 2px 0' }}><span className="sc-code sc-code-word">{r.trueCause}</span></td>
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
  const help = (
    <span className="sc-tip">{scoreHelp(evals).map((line) => <span key={line}>{line}</span>)}</span>
  );
  return (
    <section className="sc-card" aria-labelledby={`${id}-t`} data-testid="proof-strip">
      <div className="sc-row" style={{ gap: 4, marginBottom: 8 }}>
        <h2 id={`${id}-t`} className="sc-section-title" style={{ marginBottom: 0 }}>Proof</h2>
        <Tooltip content={help}>
          <button type="button" className="sc-help" aria-label="The exact scores: precision and recall"><HelpIcon label="" /></button>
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
          <div className="sc-stack">
            <p className="sc-sub">{COUNT_HELP}</p>
            <p className="sc-sub">{SCORE_HELP}</p>
          </div>
          {evals.weekA ? <PerCause title="Sample week (rules tuned on it)" view={evals.weekA} /> : null}
          {evals.weekB ? <PerCause title="New week (rules never saw it)" view={evals.weekB} /> : null}
          {!evals.weekA && !evals.weekB ? <p className="sc-sub">Nothing has been scored on this site yet.</p> : null}
        </div>
      ) : null}
    </section>
  );
}
