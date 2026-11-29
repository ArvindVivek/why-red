import type { CSSProperties } from 'react';
import ArrowRightModule from '@atlaskit/icon/core/arrow-right';
import HelpIconModule from '@atlaskit/icon/core/question-circle';
import type { PageLayout } from '../layoutMemory';
import { unwrapDefault } from '../theme';
import { LIST_SUB, LIST_TITLE } from './CauseList';
import { PER_TEST_LEAD, PER_TEST_TAIL } from './CountStrip';

const ArrowRight = unwrapDefault(ArrowRightModule);
const HelpIcon = unwrapDefault(HelpIconModule);

// Placeholders in the page's own shapes. Each bar wears the class of the text it stands in for, so it gets that
// text's line height and margins from the one stylesheet: when a font or a gap changes, the placeholder follows, and
// the page does not jump when the data lands. (The kit's LoadingState has list, table, cards and detail layouts, and
// none of them is a stack of cause cards beside a rail.)
// A bar given words is as wide as those words and wraps where they wrap: that is for copy we know before the data.
function Bar({ cls = '', width, style, children }: { cls?: string; width?: number | string; style?: CSSProperties; children?: string }) {
  return (
    <span className={`sc-skel ${cls}`} style={{ width: width ?? 'fit-content', ...style }} aria-hidden="true">
      {children ?? ' '}
    </span>
  );
}

function Stage({ num, label }: { num: number; label: string }) {
  return <span className="sc-stage"><Bar cls="sc-strip-num" width={num} /><Bar cls="sc-strip-lbl">{label}</Bar></span>;
}

function Arrow() {
  return <span className="sc-arrow" aria-hidden="true"><ArrowRight label="" /></span>;
}

// The first card of each kind spells the kind out on one more line; the sample week's first four cards all do.
const CARDS = [{ title: '38%', line: '52%' }, { title: '30%', line: '70%' }, { title: '34%', line: '64%' }, { title: '46%', line: '58%' }];

/**
 * The main column while the first answers load: the funnel, the list heading and four cause cards. `layout` is the
 * shape this browser saw last time (a notice under the funnel, a taller top row), so a return visit does not jump.
 */
export function MainSkeleton({ layout = null }: { layout?: PageLayout | null }) {
  return (
    <div className="sc-main" role="status" aria-busy="true" aria-label="Loading" data-testid="page-skeleton">
      <div className="sc-card sc-hero">
        <div className="sc-hero-top" style={layout ? { minHeight: layout.heroTop } : undefined}><Bar cls="sc-eyebrow" width={60} /></div>
        <div className="sc-funnel">
          <Stage num={56} label="red builds" />
          <Arrow />
          <Stage num={24} label="causes" />
          <Arrow />
          <span className="sc-stage sc-stage-out"><Stage num={24} label="Jira issues" /><Stage num={24} label="banner" /></span>
        </div>
        <div className="sc-hero-foot">
          <Bar>{PER_TEST_LEAD}</Bar>
          <span className="sc-help" style={{ visibility: 'hidden' }} aria-hidden="true"><HelpIcon label="" /></span>
          <Bar>{`${PER_TEST_TAIL} 00.`}</Bar>
        </div>
      </div>
      {layout && layout.notices > 0 ? <div className="sc-skel-block" style={{ height: layout.notices }} aria-hidden="true" data-testid="notice-skeleton" /> : null}
      <div>
        <Bar cls="sc-section-title">{LIST_TITLE}</Bar>
        <Bar cls="sc-sub" style={{ marginBottom: 12 }}>{LIST_SUB}</Bar>
        <ul style={{ margin: 0, padding: 0 }}>
          {CARDS.map((c) => (
            <li key={c.line} className="sc-card sc-cause" style={{ listStyle: 'none' }}>
              <div className="sc-cause-head"><Bar cls="sc-cause-out" width={132} /><Bar cls="sc-cause-out" width={112} /></div>
              <Bar cls="sc-cause-title" width={c.title} />
              <Bar cls="sc-sub" width="44%" />
              <Bar cls="sc-p" width={c.line} />
              <div className="sc-cause-foot"><Bar cls="sc-meta" width="min(330px, 70%)" /><Bar cls="sc-toggle" width={172} /></div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The slot above the log box, when this browser last saw a card pinned there (the Connect card). Nothing otherwise. */
export function PinnedSkeleton({ layout }: { layout: PageLayout | null }) {
  if (!layout || layout.railTop <= 0) return null;
  return <div className="sc-skel-block" style={{ height: layout.railTop }} aria-hidden="true" data-testid="pinned-skeleton" />;
}

/** The Proof card's shape: two two-line scores (the second with its note), two short lines, the fine print, the link. */
export function ProofSkeleton() {
  return (
    <div className="sc-card" aria-hidden="true" data-testid="proof-skeleton">
      <div className="sc-row" style={{ gap: 4, marginBottom: 8 }}><Bar cls="sc-section-title" width={48} style={{ marginBottom: 0 }} /></div>
      <ul className="sc-proof">
        <li><Bar width={116} /><Bar width="88%" /></li>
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
export function SetupSkeleton() {
  return (
    <div className="sc-card sc-setup" aria-hidden="true" data-testid="setup-skeleton">
      <div className="sc-section-title"><Bar width={44} /></div>
      {[112, 108, 148, 188, 92].map((w) => (
        <div key={w} className="sc-part"><div className="sc-part-skel"><Bar width={w} /></div></div>
      ))}
    </div>
  );
}
