import type { CSSProperties } from 'react';
import ArrowRight from '@atlaskit/icon/core/arrow-right';
import HelpIcon from '@atlaskit/icon/core/question-circle';
import InfoIcon from '@atlaskit/icon/core/status-information';
import WarningIcon from '@atlaskit/icon/core/status-warning';
import type { CauseKind } from '../../../../src/contracts';
import { KIND_COPY } from '../../../../src/kindCopy';
import type { CardParts, PageLayout, PageSeen } from '../layoutMemory';
import { countsLine } from './CauseCard';
import { CONNECT_STEPS, CONNECT_TITLE, CONNECT_WHAT, CONNECT_WITHOUT } from './ConnectCard';
import { LIST_SUB, LIST_TITLE } from './CauseList';
import { PER_TEST_LEAD, PER_TEST_TAIL, sourceNote } from './CountStrip';
import { SIMULATED_NOTE } from './OutageBanner';

// Placeholders in the page's own shapes. Each bar wears the class of the text it stands in for, so it gets that
// text's line height and margins from the one stylesheet: when a font or a gap changes, the placeholder follows, and
// the page does not jump when the data lands. (The kit's LoadingState has list, table, cards and detail layouts, and
// none of them is a stack of cause cards beside a rail.)
// A bar given words is as wide as those words and wraps where they wrap: that is for copy we know before the data,
// and for stand-in words as long as the real ones, so a line that takes two rows on a phone is two rows tall here.
// A bar with no words holds one no-break space: a plain space would collapse and leave the bar no line to stand on.
// It is built from its code, because the character itself looks like a plain space in an editor and is easily lost.
const NBSP = String.fromCharCode(0xa0);
function Bar({ cls = '', width, style, children }: { cls?: string; width?: number | string; style?: CSSProperties; children?: string }) {
  return (
    <span className={`sc-skel ${children ? 'sc-skel-lines ' : ''}${cls}`} style={{ width: width ?? 'fit-content', ...style }} aria-hidden="true">
      {children ?? NBSP}
    </span>
  );
}

function Stage({ num, label }: { num: number; label: string }) {
  return <span className="sc-stage"><Bar cls="sc-strip-num" width={num} /><Bar cls="sc-strip-lbl">{label}</Bar></span>;
}

function Arrow() {
  return <span className="sc-arrow" aria-hidden="true"><ArrowRight label="" /></span>;
}

/** A help button's room, held without the button: the placeholder has nothing to explain yet. */
function HiddenHelp() {
  return <span className="sc-help" style={{ visibility: 'hidden' }} aria-hidden="true"><HelpIcon label="" /></span>;
}

// What a first visit most often lands on: a new site's first data is the sample week, which puts its note in the
// funnel's top row and one simulated outage notice under the funnel. These are that notice's words as the preview
// shows them, so the slot is as tall as the notice at any window width.
const FIRST_NOTE = sourceNote('weekA', true) ?? '';
const FIRST_NOTICE = `${KIND_COPY.outside_outage.label}: Docker Hub pull limit reached in 2 repos since 08:40 UTC. Rerun later. `
  + 'No Jira issue yet; we file one if it happens on 3 separate days.';

/** The slot between the funnel and the list: as tall as last time, or as tall as the sample week's notice. */
function NoticeSlot({ height }: { height?: number }) {
  if (height !== undefined) return <div className="sc-skel-block" style={{ height }} aria-hidden="true" data-testid="notice-skeleton" />;
  return (
    <div className="sc-banner sc-skel-block" aria-hidden="true" data-testid="notice-skeleton">
      <span style={{ display: 'inline-flex', flexShrink: 0, visibility: 'hidden' }}><WarningIcon label="" /></span>
      <p className="sc-p" style={{ margin: 0 }}>{FIRST_NOTICE} <strong>{SIMULATED_NOTE}</strong></p>
    </div>
  );
}

// Stand-in words for a cause card, as long as the sample week's six cards. The first four are each a different kind,
// so each spells its kind out on one more line (`kind`); the last two repeat a kind and do not. The fourth has a long
// title that takes two rows on a phone.
const CARDS: ReadonlyArray<{ kind: CauseKind | null; title: string; evidence: string }> = [
  { kind: 'recurring_flaky', title: 'A root cause in a few plain words', evidence: 'The commit that both passed and failed, the repo, and the separate days' },
  { kind: 'environment_change', title: 'One cause, named for its error', evidence: 'The error line these builds share, and what changed on the machine just before it' },
  { kind: 'outside_outage', title: 'A cause named in plain words', evidence: 'What the failing builds have in common, where it started, and on how many separate days' },
  { kind: 'code_regression', title: 'A longer cause title, with its error line quoted whole', evidence: 'The commit on main it started with, the day and the hour, and every run since' },
  { kind: null, title: 'One more cause of a kind seen above', evidence: 'The commit that both passed and failed, the repo, and the two days' },
  { kind: null, title: 'The smallest cause, in plain words', evidence: 'The error line these builds share, in how many repos, and on which day' },
];
// The meaning line's words for a remembered card, whose kind the placeholder cannot know.
const ANY_MEANING = KIND_COPY.outside_outage.meaning;
const COUNTS = countsLine({ failureCount: 38, repoCount: 5, dayCount: 3 });
const SEARCH = 'In Rovo search';
// The dot before the search words and the gap after it (.sc-dot, .sc-meta-search).
const DOT = 14;

// No single row of a card's text is taller than this; a part taller than this wrapped.
const ONE_ROW = 24;

/** A part as tall as it was last time. One row keeps its words on one row, so the bar ends where the line would. */
const sized = (h: number | undefined): CSSProperties | undefined =>
  (h === undefined ? undefined : { height: h, overflow: 'hidden', whiteSpace: h <= ONE_ROW ? 'nowrap' : undefined });

/** One cause card: in stand-in words alone on a first visit, and with `parts` each part is as tall as it was last time. */
function CardSkeleton({ words, parts, connected }: { words: (typeof CARDS)[number]; parts?: CardParts; connected: boolean }) {
  const [head, title, meaning, evidence, foot] = parts ?? [];
  const oneRow: CSSProperties | undefined = foot !== undefined && foot <= ONE_ROW ? { flexWrap: 'nowrap' } : undefined;
  // A remembered card has the meaning line it had; a stand-in card has it when its kind is new to the list.
  const hasMeaning = meaning === undefined ? words.kind !== null : meaning > 0;
  return (
    <li className="sc-card sc-cause" style={{ listStyle: 'none' }}>
      <div className="sc-cause-head" style={sized(head)}><Bar cls="sc-cause-out" width={132} /><Bar cls="sc-cause-out" width={112} /></div>
      <Bar cls="sc-cause-title" style={sized(title)}>{words.title}</Bar>
      {hasMeaning ? <Bar cls="sc-sub" style={sized(meaning)}>{words.kind ? KIND_COPY[words.kind].meaning : ANY_MEANING}</Bar> : null}
      <Bar cls="sc-p" style={sized(evidence)}>{words.evidence}</Bar>
      <div className="sc-cause-foot" style={{ ...sized(foot), ...oneRow }}>
        <div className="sc-meta" style={oneRow}><Bar>{COUNTS}</Bar>{connected ? <Bar style={{ paddingLeft: DOT }}>{SEARCH}</Bar> : null}</div>
        <Bar cls="sc-toggle" width={172} />
      </div>
    </li>
  );
}

/**
 * The main column while the first answers load: the funnel, the list heading and the cause cards.
 * `layout` is the shape this browser saw at this window width, in px, so a return visit does not jump. Without it the
 * unknown parts are set in words: `seen` says which of them the last page held at another width, and with nothing
 * remembered the page takes the sample week's shape (its note, its notice and six cards).
 */
export function MainSkeleton({ layout = null, seen = null, connected = true }: { layout?: PageLayout | null; seen?: PageSeen | null; connected?: boolean }) {
  const note = !layout && (seen ? seen.note : true);
  const notice = layout ? layout.notices > 0 : seen ? seen.notice : true;
  const cards: ReadonlyArray<CardParts | undefined> = layout && layout.cards.length > 0 ? layout.cards : CARDS.map(() => undefined);
  return (
    <div className="sc-main" role="status" aria-busy="true" aria-label="Loading" data-testid="page-skeleton">
      <div className="sc-card sc-hero">
        <div className="sc-hero-top" style={layout ? { minHeight: layout.heroTop } : undefined}>
          <Bar cls="sc-eyebrow" width={60} />
          {note ? <Bar cls="sc-sub">{FIRST_NOTE}</Bar> : null}
        </div>
        <div className="sc-funnel">
          <Stage num={56} label="red builds" />
          <Arrow />
          <Stage num={24} label="causes" />
          <Arrow />
          <span className="sc-stage sc-stage-out">
            <Stage num={24} label="Jira issues" />
            <span className="sc-plus" aria-hidden="true">+</span>
            <span className="sc-stage">
              <Bar cls="sc-strip-num" width={24} />
              <span className="sc-strip-lbl sc-lbl-help"><Bar>banner</Bar><HiddenHelp /></span>
            </span>
          </span>
        </div>
        <div className="sc-hero-foot">
          <Bar>{PER_TEST_LEAD}</Bar>
          <HiddenHelp />
          <Bar>{`${PER_TEST_TAIL} 00.`}</Bar>
        </div>
      </div>
      {notice ? <NoticeSlot height={layout ? layout.notices : undefined} /> : null}
      <div>
        <Bar cls="sc-section-title">{LIST_TITLE}</Bar>
        <Bar cls="sc-sub" style={{ marginBottom: 12 }}>{LIST_SUB}</Bar>
        <ul style={{ margin: 0, padding: 0 }}>
          {cards.map((parts, i) => {
            const words = CARDS[i % CARDS.length];
            return words ? <CardSkeleton key={i} words={words} parts={parts} connected={connected} /> : null;
          })}
        </ul>
      </div>
    </div>
  );
}

/** Whether the loading page expects the Connect card pinned above the log box (not connected yet). */
export function expectsPinned(layout: PageLayout | null, seen: PageSeen | null): boolean {
  return layout ? layout.railTop > 0 : seen ? seen.railTop > 0 : true;
}

/**
 * The slot above the log box, when this browser last saw a card pinned there (the Connect card). Nothing when it saw
 * none. The rail is one width on every wide screen, so the height seen at another window width still fits.
 * With nothing remembered (a first visit) it is the Connect card in words: a new install is never connected yet, and
 * without the slot the log box jumped down by the card's height when the data landed (live, 2026-12-04).
 */
export function PinnedSkeleton({ layout, seen = null }: { layout: PageLayout | null; seen?: PageSeen | null }) {
  if (!layout && !seen) {
    return (
      <div className="sc-card" aria-hidden="true" data-testid="pinned-skeleton">
        <div className="sc-row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <span style={{ display: 'inline-flex', flexShrink: 0, visibility: 'hidden' }}><InfoIcon label="" /></span>
          <div className="sc-stack" style={{ gap: 8 }}>
            <Bar cls="sc-section-title" style={{ margin: 0 }}>{CONNECT_TITLE}</Bar>
            <Bar cls="sc-p">{CONNECT_STEPS}</Bar>
            <Bar cls="sc-p">{CONNECT_WHAT}</Bar>
            <Bar cls="sc-sub">{CONNECT_WITHOUT}</Bar>
          </div>
        </div>
      </div>
    );
  }
  const height = layout ? layout.railTop : seen ? seen.railTop : 0;
  if (height <= 0) return null;
  return <div className="sc-skel-block" style={{ height }} aria-hidden="true" data-testid="pinned-skeleton" />;
}

/** The Proof card's shape: two two-line results (the second with its note), two short lines, the fine print, the link. */
export function ProofSkeleton() {
  return (
    <div className="sc-card" aria-hidden="true" data-testid="proof-skeleton">
      <div className="sc-row" style={{ gap: 4, marginBottom: 8 }}><Bar cls="sc-section-title" width={48} style={{ marginBottom: 0 }} /></div>
      <ul className="sc-proof">
        <li><Bar width={116} /><Bar width="82%" /></li>
        <li><Bar width={236} /><Bar width={104} /><Bar cls="sc-proof-why" width="82%" /></li>
        <li><Bar width={196} /></li>
        <li><Bar width={128} /></li>
      </ul>
      <Bar cls="sc-sub" width="96%" style={{ marginTop: 8 }} />
      <Bar cls="sc-sub" width="62%" />
      <Bar cls="sc-toggle" width={132} style={{ marginTop: 8 }} />
    </div>
  );
}

/** The Setup card's shape: its title and five closed rows. */
export function SetupSkeleton({ connected = true }: { connected?: boolean }) {
  // Setup lists "Search in Rovo" (the second row) only once connected; before that the Connect card is pinned instead.
  const rows = connected ? [112, 108, 148, 188, 92] : [112, 148, 188, 92];
  return (
    <div className="sc-card sc-setup" aria-hidden="true" data-testid="setup-skeleton">
      <div className="sc-section-title"><Bar width={44} /></div>
      {rows.map((w) => (
        <div key={w} className="sc-part"><div className="sc-part-skel"><Bar width={w} /></div></div>
      ))}
    </div>
  );
}
