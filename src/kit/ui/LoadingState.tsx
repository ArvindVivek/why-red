import type { CSSProperties } from 'react';
import Skeleton from '@atlaskit/skeleton';
import { token } from '@atlaskit/tokens';
import { colors, space, useReducedMotion } from './theme';

export type ListLayout = 'list' | 'table' | 'cards' | 'detail';
export interface LoadingStateProps { layout: ListLayout; rows: number }

export const SKELETON_ROW_TESTID = 'kit-skeleton-row';

// Widths vary a little so the placeholder reads as text, not as a block; fixed so it never shifts.
const LINE_WIDTHS = ['92%', '78%', '85%', '64%', '90%', '72%'];
const lineWidth = (i: number): string => LINE_WIDTHS[i % LINE_WIDTHS.length] ?? '80%';
const COLUMNS = [0, 1, 2, 3];

/**
 * Skeleton in the exact shape of the final layout, so nothing jumps when data arrives.
 * `rows` is the number of list items, table rows, cards, or text lines.
 */
export function LoadingState({ layout, rows }: LoadingStateProps) {
  const shimmer = !useReducedMotion();
  const items = Array.from({ length: Math.max(0, Math.floor(rows)) }, (_, i) => i);

  const frame: CSSProperties = layout === 'cards'
    ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: space.s200 }
    : { display: 'flex', flexDirection: 'column', gap: layout === 'detail' ? space.s150 : space.s200 };

  return (
    <div role="status" aria-busy="true" aria-label="Loading" style={frame} data-layout={layout}>
      {layout === 'table' ? (
        <div style={{ display: 'flex', gap: space.s200, paddingBottom: space.s100, borderBottom: `1px solid ${colors.border}` }} data-testid="kit-skeleton-head">
          {COLUMNS.map((c) => <Skeleton key={c} width="25%" height={12} isShimmering={shimmer} />)}
        </div>
      ) : null}
      {layout === 'detail' ? (
        <div data-testid="kit-skeleton-title" style={{ marginBottom: space.s100 }}>
          <Skeleton width="45%" height={28} isShimmering={shimmer} />
        </div>
      ) : null}
      {items.map((i) => (
        <div key={i} data-testid={SKELETON_ROW_TESTID} style={rowStyle(layout)}>
          {layout === 'list' ? (
            <>
              <Skeleton width={32} height={32} borderRadius={token('radius.full')} isShimmering={shimmer} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: space.s100 }}>
                <Skeleton width={lineWidth(i)} height={14} isShimmering={shimmer} />
                <Skeleton width="40%" height={12} isShimmering={shimmer} />
              </div>
            </>
          ) : null}
          {layout === 'table' ? COLUMNS.map((c) => (
            <Skeleton key={c} width="25%" height={16} isShimmering={shimmer} />
          )) : null}
          {layout === 'cards' ? (
            <>
              <Skeleton width="60%" height={16} isShimmering={shimmer} />
              <Skeleton width="100%" height={12} isShimmering={shimmer} />
              <Skeleton width={lineWidth(i)} height={12} isShimmering={shimmer} />
              <div style={{ marginTop: space.s100 }}><Skeleton width={72} height={24} isShimmering={shimmer} /></div>
            </>
          ) : null}
          {layout === 'detail' ? <Skeleton width={lineWidth(i)} height={14} isShimmering={shimmer} /> : null}
        </div>
      ))}
    </div>
  );
}

function rowStyle(layout: ListLayout): CSSProperties {
  switch (layout) {
    case 'list': return { display: 'flex', alignItems: 'center', gap: space.s150 };
    case 'table': return { display: 'flex', gap: space.s200 };
    case 'cards': return { display: 'flex', flexDirection: 'column', gap: space.s100, padding: space.s200, border: `1px solid ${colors.border}`, borderRadius: 8, minHeight: 120 };
    case 'detail': return {};
  }
}
