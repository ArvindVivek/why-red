import type { Overview } from '../../../../src/resolverContracts';
import { CauseList } from './CauseList';

export interface CollapseSlotProps { overview: Overview }

/**
 * Placeholder for the collapse (design 1.2, item 3): red tiles flying into the cause cards. WP-F7 owns the animation
 * and replaces the body of this component; until then it renders the cause list statically. The list keeps the
 * `data-cause-id` hooks on each card, and `overview.causes[].runTileIds` has one id per red build.
 */
export function CollapseSlot({ overview }: CollapseSlotProps) {
  return (
    <div data-testid="collapse-slot">
      <CauseList causes={overview.causes} connected={overview.connection.connected} />
    </div>
  );
}
