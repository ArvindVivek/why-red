import TooltipModule from '@atlaskit/tooltip';
import HelpIconModule from '@atlaskit/icon/core/question-circle';
import type { Overview } from '../../../../src/resolverContracts';
import { colors, unwrapDefault, useCountUp } from '../theme';

const Tooltip = unwrapDefault(TooltipModule);
const HelpIcon = unwrapDefault(HelpIconModule);

const PER_TEST_HELP = 'Counts each distinct failing test, plus each failing job with no test name.';

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

function Num({ value }: { value: number }) {
  const shown = useCountUp(value);
  return <span className="sc-strip-num">{shown}</span>;
}

/** "This week: 214 red builds → 6 causes → 5 Jira issues, 1 banner. A tool that files one issue per test would file 41." */
export function CountStrip({ counts }: { counts: Overview['counts'] }) {
  return (
    <section className="sc-card" aria-label="This week" data-testid="count-strip">
      <div className="sc-strip">
        <span className="sc-strip-lbl" style={{ fontWeight: 600 }}>This week:</span>
        <span><Num value={counts.redBuilds} /> <span className="sc-strip-lbl">red {plural(counts.redBuilds, 'build', 'builds')}</span></span>
        <span className="sc-arrow" aria-hidden="true">{'→'}</span>
        <span><Num value={counts.causes} /> <span className="sc-strip-lbl">{plural(counts.causes, 'cause', 'causes')}</span></span>
        <span className="sc-arrow" aria-hidden="true">{'→'}</span>
        <span>
          <Num value={counts.issues} /> <span className="sc-strip-lbl">Jira {plural(counts.issues, 'issue', 'issues')},</span>
          <Num value={counts.banners} /> <span className="sc-strip-lbl">{plural(counts.banners, 'banner', 'banners')}</span>
        </span>
      </div>
      <p className="sc-p" style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
        <span>A tool that files one issue per test</span>
        <Tooltip content={PER_TEST_HELP}>
          <button type="button" className="sc-chip-btn" aria-label="What counts as a test?"
            style={{ background: 'none', border: 0, padding: 0, cursor: 'help', display: 'inline-flex', color: colors.iconSubtle }}>
            <HelpIcon label="" />
          </button>
        </Tooltip>
        <span>would file <strong>{counts.perTest}</strong>.</span>
      </p>
    </section>
  );
}
