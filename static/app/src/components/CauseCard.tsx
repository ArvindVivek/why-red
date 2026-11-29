import { Fragment, useId, useState, type ReactNode } from 'react';
import LozengeModule from '@atlaskit/lozenge';
import TooltipModule from '@atlaskit/tooltip';
import ChevronDownModule from '@atlaskit/icon/core/chevron-down';
import ChevronRightModule from '@atlaskit/icon/core/chevron-right';
import { FLAKY_TOOLTIP } from '../../../../src/kindCopy';
import type { CauseKind } from '../../../../src/contracts';
import type { CauseCard as CauseCardData } from '../../../../src/resolverContracts';
import { openLink } from '../api';
import { colors, unwrapDefault } from '../theme';

const Lozenge = unwrapDefault(LozengeModule);
const Tooltip = unwrapDefault(TooltipModule);
const ChevronDown = unwrapDefault(ChevronDownModule);
const ChevronRight = unwrapDefault(ChevronRightModule);

/** Evidence and titles use `backticks` for code; render those parts as code so errors read as errors. */
export function InlineCode({ text }: { text: string }): ReactNode {
  return text.split(/(`[^`]+`)/).map((part, i) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2
      ? <code key={i} className="sc-code">{part.slice(1, -1)}</code>
      : <Fragment key={i}>{part}</Fragment>);
}

// Kind chip colors come from Atlaskit. Plum is never a chip color, and nothing here is red: we never blame.
const CHIP: Record<CauseKind, 'default' | 'inprogress' | 'moved' | 'new' | 'removed' | 'success'> = {
  code_regression: 'inprogress', environment_change: 'new', recurring_flaky: 'default', outside_outage: 'moved', unsure: 'default',
};

const JOINED_BY = { exact: 'same error', fail_together: 'fail together', ai: 'AI' } as const;

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "38 failures · 5 repos · 2 days": numbers explain themselves (design 1.4). */
export function countsLine(c: Pick<CauseCardData, 'failureCount' | 'repoCount' | 'dayCount'>): string {
  return [plural(c.failureCount, 'failure', 'failures'), plural(c.repoCount, 'repo', 'repos'), plural(c.dayCount, 'day', 'days')].join(' · ');
}

const DOT = { synced: colors.iconSuccess, waiting: colors.iconSubtle, error: colors.iconWarning } as const;

function searchText(card: CauseCardData, connected: boolean): string {
  if (card.search === 'synced') return `Searchable in Rovo · version ${card.searchVersion}`;
  if (card.search === 'error') return 'Search sync failed. We try again on the next change.';
  return connected ? 'Syncing to Rovo' : 'Waiting for Connect';
}

export interface CauseCardProps {
  card: CauseCardData;
  connected: boolean;
  /** True the first time this kind appears in the list: its meaning is spelled out once, at first contact. */
  showMeaning?: boolean;
}

export function CauseCard({ card, connected, showMeaning = false }: CauseCardProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  // "flaky" appears only here, in the chip's tooltip (design 1.4).
  const tip = card.kind === 'recurring_flaky' ? FLAKY_TOOLTIP : card.kindMeaning;
  const jira = card.jira;

  return (
    <li className="sc-card sc-cause" data-cause-id={card.id} style={{ listStyle: 'none' }}>
      {/* The kind on the left and the Jira outcome on the right: down the right edge the list reads as the funnel's last step. */}
      <div className="sc-cause-head">
        <span className="sc-cause-chips">
          <Tooltip content={tip}>
            <span tabIndex={0} style={{ display: 'inline-flex' }}><Lozenge appearance={CHIP[card.kind]}>{card.kindLabel}</Lozenge></span>
          </Tooltip>
          {card.simulated ? <Lozenge>Simulated</Lozenge> : null}
        </span>
        <span className="sc-cause-out">
          {'key' in jira ? (
            <>
              <span>Jira issue</span>
              <a className="sc-link" href={jira.url} onClick={(e) => { e.preventDefault(); openLink(jira.url); }}>{jira.key}</a>
            </>
          ) : 'banner' in jira ? <span>Banner only</span> : <span>Card only: not sorted yet</span>}
        </span>
      </div>
      <h3 className="sc-cause-title"><InlineCode text={card.title} /></h3>
      {showMeaning ? <p className="sc-sub">{card.kindMeaning}</p> : null}
      <p className="sc-p"><InlineCode text={card.kindEvidence} /></p>
      <div className="sc-cause-foot">
        <div className="sc-meta">
          <span>{countsLine(card)}</span>
          <span className="sc-meta-search">
            <span className="sc-dot" aria-hidden="true" style={{ background: DOT[card.search] }} />
            {searchText(card, connected)}
          </span>
        </div>
        <button type="button" className="sc-toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
          <span aria-hidden="true" style={{ display: 'inline-flex' }}>{open ? <ChevronDown label="" /> : <ChevronRight label="" />}</span>
          How these were grouped
        </button>
      </div>
      {open ? (
        <div id={panelId}>
          {card.joins.map((j) => (
            <div className="sc-join" key={j.signatureHash}>
              {j.errorLine ? <span className="sc-p"><InlineCode text={`\`${j.errorLine.replace(/`/g, "'")}\``} /></span> : null}
              <span className="sc-sub">joined by: {JOINED_BY[j.joinedBy]}{j.reason ? ` · ${j.reason}` : ''}</span>
            </div>
          ))}
        </div>
      ) : null}
    </li>
  );
}
