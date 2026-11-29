// FROZEN shared copy (design 1.4): the plain name and first-contact meaning of each cause kind. The app page,
// the sidebar and Rovo all read this, so the three surfaces say the same words. Lead-owned.
import type { CauseKind } from './contracts';

export const KIND_COPY: Readonly<Record<CauseKind, { label: string; meaning: string }>> = {
  code_regression: { label: 'Broke on main', meaning: 'A commit on main started this, and every run since fails.' },
  environment_change: {
    label: 'Build machine changed',
    meaning: 'Something on the build machine changed, like a missing tool.',
  },
  recurring_flaky: { label: 'Fails at random', meaning: 'The same commit both passed and failed.' },
  outside_outage: { label: 'Outside service down', meaning: 'A registry or network outside your code failed.' },
  unsure: { label: 'Not sorted yet', meaning: 'No rule matched yet.' },
};

/** Design 1.4: "flaky" appears only here, in the kind chip's tooltip. */
export const FLAKY_TOOLTIP = 'Fails at random (flaky)';
