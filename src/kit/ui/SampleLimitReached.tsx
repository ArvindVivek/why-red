import InfoIconModule from '@atlaskit/icon/core/status-information';
import { colors, fonts, panel, space, unwrapDefault } from './theme';

const InfoIcon = unwrapDefault(InfoIconModule);

export const SAMPLE_LIMIT_COPY =
  "This sample has used today's AI limit. Everything else still works. The limit resets at midnight UTC.";

/** Shown when a model call comes back with the `cap_reached` reason. */
export function SampleLimitReached() {
  return (
    <div role="status" style={{ ...panel, display: 'flex', alignItems: 'flex-start', gap: space.s150 }} data-testid="kit-sample-limit">
      <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}>
        <InfoIcon label="" color={colors.iconInformation} />
      </span>
      <p style={{ margin: 0, font: fonts.body, color: colors.text }}>{SAMPLE_LIMIT_COPY}</p>
    </div>
  );
}
