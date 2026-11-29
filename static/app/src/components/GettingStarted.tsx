import { Fragment } from 'react';
import ArrowRightModule from '@atlaskit/icon/core/arrow-right';
import { unwrapDefault } from '../theme';

const ArrowRight = unwrapDefault(ArrowRightModule);

/** The funnel in words, for a site with no builds yet. No numbers: there is nothing to count until a build arrives. */
export const STEPS = [
  { title: 'Red builds come in', body: 'One step in your CI sends the log of each failed build.' },
  { title: 'We group them by cause', body: 'Builds that failed for the same reason become one cause, however many repos they are in.' },
  {
    title: 'One Jira issue per cause',
    body: 'Each cause gets one issue, not one per failed test. An outage outside your code gets a banner here instead.',
  },
] as const;

/** Under the empty state: what this page will show, as the same three steps and arrows the funnel has once there is data. */
export function GettingStarted() {
  return (
    <section className="sc-card" aria-labelledby="sc-start-title" data-testid="getting-started">
      <h2 id="sc-start-title" className="sc-section-title" style={{ marginBottom: 12 }}>What you will see here</h2>
      <ol className="sc-steps">
        {STEPS.map((s, i) => (
          <Fragment key={s.title}>
            {i > 0 ? <li className="sc-arrow" aria-hidden="true"><ArrowRight label="" /></li> : null}
            <li className="sc-step">
              <span className="sc-step-num" aria-hidden="true">{i + 1}</span>
              <h3 className="sc-step-title">{s.title}</h3>
              <p className="sc-p">{s.body}</p>
            </li>
          </Fragment>
        ))}
      </ol>
    </section>
  );
}
