import ButtonModule from '@atlaskit/button/new';
import ErrorIconModule from '@atlaskit/icon/core/status-error';
import { colors, fonts, iconBadge, space, unwrapDefault } from './theme';

const Button = unwrapDefault(ButtonModule);
const ErrorIcon = unwrapDefault(ErrorIconModule);

export interface ErrorStateProps { title?: string; onRetry: () => void }

const DEFAULT_TITLE = 'Something went wrong. Try again.';
// A friendly title is one short sentence. Anything longer, or with a line break, is far more
// likely to be a message or stack trace passed in by mistake (contract rule 5), so it is not shown.
const MAX_TITLE_LENGTH = 120;

function plainTitle(title: unknown): string {
  if (title === undefined) return DEFAULT_TITLE;
  if (typeof title === 'string' && title.trim() !== '' && title.length <= MAX_TITLE_LENGTH && !/[\r\n]/.test(title)) {
    return title;
  }
  // Detail goes to the console only; the person sees the plain fallback.
  console.error('[forge-agent-kit/ui] ErrorState ignored a title that is not plain copy', title);
  return DEFAULT_TITLE;
}

/** The themed failure state. It never shows raw error text; log the real error before rendering this. */
export function ErrorState({ title, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: space.s150, padding: `${space.s400} ${space.s300}`, color: colors.text }}
      data-testid="kit-error-state"
    >
      <span style={iconBadge} aria-hidden="true">
        <ErrorIcon label="" color={colors.iconDanger} />
      </span>
      <p style={{ margin: 0, font: fonts.headingSmall, color: colors.text }}>{plainTitle(title)}</p>
      <Button appearance="primary" onClick={() => onRetry()}>Try again</Button>
    </div>
  );
}
