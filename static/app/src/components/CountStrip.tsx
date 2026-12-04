import Tooltip from '@atlaskit/tooltip';
import ArrowRight from '@atlaskit/icon/core/arrow-right';
import HelpIcon from '@atlaskit/icon/core/question-circle';
import type { Overview } from '../../../../src/resolverContracts';
import { useCountUp } from '../theme';

const PER_TEST_HELP = 'Counts each distinct failing test, plus each failing job with no test name.';
/** Why some causes get a banner instead of an issue (the banner rule, design 4). */
export const BANNER_HELP = 'When an outside service is down (a package registry, a rate limit), this page shows a banner instead of filing a Jira issue. It files one only if the outage comes back on three separate days.';

/** The comparison line under the funnel, in its two halves. The loading placeholder sets the same words. */
export const PER_TEST_LEAD = 'A tool that files one issue per test';
export const PER_TEST_TAIL = 'would file';

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/**
 * Says where the numbers come from while sample data is on the page, in design 7's exact words. Nothing shows for
 * a site's own builds.
 */
export function sourceNote(source: Overview['source'], hasSampleData: boolean): string | null {
  if (source === 'weekA') return 'Sample week: real failure logs from eight sample repos, replayed as one week.';
  if (source === 'weekB') return 'Hold-out week: a second set of real failure logs, with causes the rules had never seen.';
  return hasSampleData ? 'Includes sample data.' : null;
}

function Num({ value, accent = false }: { value: number; accent?: boolean }) {
  const shown = useCountUp(value);
  return <span className={accent ? 'sc-strip-num accent' : 'sc-strip-num'}>{shown}</span>;
}

function Arrow() {
  return <span className="sc-arrow" aria-hidden="true"><ArrowRight label="" /></span>;
}

/** Punctuation that makes the strip one sentence for a screen reader, without printing it between the big numbers. */
function Quiet({ children }: { children: string }) {
  return <span className="sr-only">{children}</span>;
}

export interface CountStripProps {
  counts: Overview['counts'];
  source?: Overview['source'];
  hasSampleData?: boolean;
}

/**
 * The funnel, and the page's hero: "This week: 135 red builds → 6 causes → 5 Jira issues + 1 banner. A tool that files
 * one issue per test would file 39." The causes count carries the accent: it is the step this app adds.
 */
export function CountStrip({ counts, source = 'live', hasSampleData = false }: CountStripProps) {
  const note = sourceNote(source, hasSampleData);
  return (
    <section className="sc-card sc-hero" aria-label="This week" data-testid="count-strip">
      <div className="sc-hero-top">
        <span className="sc-eyebrow">This week<Quiet>:</Quiet></span>
        {note ? <span className="sc-sub" data-testid="source-note">{note}</span> : null}
      </div>
      <div className="sc-funnel">
        <span className="sc-stage"><Num value={counts.redBuilds} /> <span className="sc-strip-lbl">red {plural(counts.redBuilds, 'build', 'builds')}</span></span>
        <Arrow />
        <span className="sc-stage"><Num value={counts.causes} accent /> <span className="sc-strip-lbl">{plural(counts.causes, 'cause', 'causes')}</span></span>
        <Arrow />
        <span className="sc-stage sc-stage-out">
          <span className="sc-stage"><Num value={counts.issues} /> <span className="sc-strip-lbl">Jira {plural(counts.issues, 'issue', 'issues')}</span></span>
          <span className="sc-plus" aria-hidden="true">+</span><Quiet> plus </Quiet>
          <span className="sc-stage">
            <Num value={counts.banners} />{' '}
            <span className="sc-strip-lbl sc-lbl-help">
              {plural(counts.banners, 'banner', 'banners')}
              <Tooltip content={BANNER_HELP}>
                <button type="button" className="sc-help" aria-label="What is a banner?"><HelpIcon label="" /></button>
              </Tooltip>
            </span>
          </span>
        </span>
      </div>
      <p className="sc-hero-foot">
        <span>{PER_TEST_LEAD}</span>
        <Tooltip content={PER_TEST_HELP}>
          <button type="button" className="sc-help" aria-label="What counts as a test?">
            <HelpIcon label="" />
          </button>
        </Tooltip>
        <span>{PER_TEST_TAIL} <strong>{counts.perTest}</strong>.</span>
      </p>
    </section>
  );
}
