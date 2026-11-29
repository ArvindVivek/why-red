import type { ReactNode } from 'react';
import InboxIconModule from '@atlaskit/icon/core/inbox';
import { colors, fonts, iconBadge, space, unwrapDefault } from './theme';

const InboxIcon = unwrapDefault(InboxIconModule);

export interface EmptyStateProps { title: string; body: string; action?: ReactNode }

/** One sentence and one button, for a screen with nothing to show yet. */
export function EmptyState({ title, body, action }: EmptyStateProps) {
  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: space.s150, padding: `${space.s400} ${space.s300}`, color: colors.text }}
      data-testid="kit-empty-state"
    >
      <span style={iconBadge} aria-hidden="true">
        <InboxIcon label="" color={colors.icon} />
      </span>
      <h2 style={{ margin: 0, font: fonts.headingSmall, color: colors.text }}>{title}</h2>
      <p style={{ margin: 0, maxWidth: 420, font: fonts.body, color: colors.textSubtle }}>{body}</p>
      {action ? <div style={{ marginTop: space.s100 }}>{action}</div> : null}
    </div>
  );
}
