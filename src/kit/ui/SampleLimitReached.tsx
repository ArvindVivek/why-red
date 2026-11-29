import InfoIconModule from '@atlaskit/icon/core/status-information';
import { colors, fonts, panel, space, unwrapDefault } from './theme';
import { formatResetTime } from './format';

const InfoIcon = unwrapDefault(InfoIconModule);

/**
 * The first two sentences are design section 8's wording. The reset sentence names the viewer's
 * local time when `resetsAt` is known, and says "every day" otherwise. It never says "UTC".
 */
export function sampleLimitCopy(resetsAt?: string): string {
  const time = formatResetTime(resetsAt);
  const reset = time ? `The limit resets at ${time}.` : 'The limit resets every day.';
  return `This sample has used today's AI limit. Everything else still works. ${reset}`;
}

export interface SampleLimitReachedProps {
  /** ISO time of the next reset (`kit.limits` returns it). Shown in the viewer's local time. */
  resetsAt?: string;
}

/**
 * Shown when a model call comes back with the `cap_reached` reason. `LimitsLine` renders this
 * itself once the limit is used up, so an app that mounts `LimitsLine` does not mount this too.
 */
export function SampleLimitReached({ resetsAt }: SampleLimitReachedProps = {}) {
  return (
    <div role="status" style={{ ...panel, display: 'flex', alignItems: 'flex-start', gap: space.s150 }} data-testid="kit-sample-limit">
      <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}>
        <InfoIcon label="" color={colors.iconInformation} />
      </span>
      <p style={{ margin: 0, font: fonts.body, color: colors.text }}>{sampleLimitCopy(resetsAt)}</p>
    </div>
  );
}
