import type { CauseCard as CauseCardData } from '../../../../src/resolverContracts';
import { CauseCard } from './CauseCard';

export interface CauseListProps { causes: CauseCardData[]; connected: boolean }

/** Causes in the order the resolver ranked them (failures times repos, biggest first). */
export function CauseList({ causes, connected }: CauseListProps) {
  const seen = new Set<string>();
  return (
    <section aria-labelledby="sc-causes-title">
      <h2 id="sc-causes-title" className="sc-section-title">Causes, biggest first</h2>
      <p className="sc-sub" style={{ marginBottom: 12 }}>Each cause is one root problem behind many red builds. Ranked by failures times repos.</p>
      <ul style={{ margin: 0, padding: 0 }}>
        {causes.map((c) => {
          const first = !seen.has(c.kind);
          seen.add(c.kind);
          return <CauseCard key={c.id} card={c} connected={connected} showMeaning={first} />;
        })}
      </ul>
    </section>
  );
}
