import ButtonModule from '@atlaskit/button/new';
import ErrorIconModule from '@atlaskit/icon/core/status-error';
import { colors, fonts, iconBadge, space, unwrapDefault } from './theme';

const Button = unwrapDefault(ButtonModule);
const ErrorIcon = unwrapDefault(ErrorIconModule);

export interface ErrorStateProps {
  /** One plain sentence for this screen. Shown in full, however long, as long as it is one line of text. */
  title?: string;
  /** The app's name, used in the default title: "<appName> hit a problem. Try again." */
  appName?: string;
  onRetry: () => void;
  /**
   * v0.1.1. `'center'` (the default) centers the icon, title and button in a roomy block, for a
   * whole page. `'left'` lines them up on the left with less padding, for a panel or a list row.
   */
  align?: 'center' | 'left';
}

function defaultTitle(appName?: string): string {
  const name = typeof appName === 'string' ? appName.trim() : '';
  return name ? `${name} hit a problem. Try again.` : 'Something went wrong. Try again.';
}

// A friendly title is plain text on one line. A multi-line string, or anything that is not a
// string (an Error object), is far more likely to be a message or stack trace passed in by
// mistake (contract rule 5), so it is not shown. Length is not a reason to refuse a title: a
// long, deliberate sentence wraps instead.
function plainTitle(title: unknown, appName?: string): string {
  if (title === undefined) return defaultTitle(appName);
  if (typeof title === 'string' && title.trim() !== '' && !/[\r\n]/.test(title)) return title;
  // Detail goes to the console only; the person sees the plain fallback.
  console.error('[forge-agent-kit/ui] ErrorState ignored a title that is not plain copy', title);
  return defaultTitle(appName);
}

/** The themed failure state. It never shows raw error text; log the real error before rendering this. */
export function ErrorState({ title, appName, onRetry, align = 'center' }: ErrorStateProps) {
  const left = align === 'left';
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: left ? 'flex-start' : 'center',
        textAlign: left ? 'left' : 'center',
        gap: space.s150,
        padding: left ? `${space.s200} 0` : `${space.s400} ${space.s300}`,
        color: colors.text,
      }}
      data-testid="kit-error-state"
      data-align={align === 'left' ? 'left' : 'center'}
    >
      <span style={iconBadge} aria-hidden="true">
        <ErrorIcon label="" color={colors.iconDanger} />
      </span>
      <p style={{ margin: 0, maxWidth: '100%', overflowWrap: 'anywhere', font: fonts.headingSmall, color: colors.text }}>{plainTitle(title, appName)}</p>
      <Button appearance="primary" onClick={() => onRetry()}>Try again</Button>
    </div>
  );
}
