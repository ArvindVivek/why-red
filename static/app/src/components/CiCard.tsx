import { useEffect, useRef } from 'react';
import type { SetupView } from '../../../../src/resolverContracts';
import { prefersReducedMotion } from '../theme';
import { CiSnippets } from './CiSnippets';

/**
 * The one step to start, on a site with no builds: the CI how-to in the main column, where the snippet has room to
 * show each line whole. Once builds arrive it lives in Setup, as a closed row. `request` goes up by one each time the
 * empty state's "Add to your CI" button is pressed.
 */
export function CiCard({ setup, request }: { setup: SetupView; request: number }) {
  const card = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (request === 0) return;
    const el = card.current;
    if (typeof el?.scrollIntoView === 'function') el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    // Focus follows, so a keyboard user lands on the step they asked for.
    title.current?.focus({ preventScroll: true });
  }, [request]);

  return (
    <section ref={card} className="sc-card" aria-labelledby="sc-ci-title" data-testid="ci-card">
      <h2 id="sc-ci-title" ref={title} tabIndex={-1} className="sc-section-title" style={{ marginBottom: 4 }}>Add to your CI</h2>
      <CiSnippets setup={setup} />
    </section>
  );
}
