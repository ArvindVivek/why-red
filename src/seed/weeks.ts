// The bundled sample weeks (design 7). Week A is the week the rules were built on. Week B is the hold-out, captured
// after the rules were frozen (seed/FROZEN.json) and never opened by anyone tuning the engine (CLAUDE.md rule 4).
import type { IngestPayload, RunSource } from '../contracts';
import type { Truth } from '../eval/score';
import weekAPayloads from '../../seed/weekA/payloads.json';
import weekATruth from '../../seed/weekA.truth.json';
import weekAOneMore from '../../seed/weekA/oneMore.json';
import weekBPayloads from '../../seed/weekB/payloads.json';
import weekBTruth from '../../seed/weekB.truth.json';

export type Week = 'A' | 'B';

export interface SampleWeek {
  week: Week;
  source: RunSource;
  payloads: IngestPayload[];
  truth: Truth;
}

export function sourceOf(week: Week): RunSource {
  return week === 'A' ? 'weekA' : 'weekB';
}

export function loadWeek(week: Week): SampleWeek | null {
  if (week === 'B') return { week, source: 'weekB', payloads: weekBPayloads as IngestPayload[], truth: weekBTruth as Truth };
  return { week, source: 'weekA', payloads: weekAPayloads as IngestPayload[], truth: weekATruth as Truth };
}

/** "Send one more failure" (design 7): the next scheduled tsc failure, posted as live. */
export function oneMorePayload(): IngestPayload {
  return weekAOneMore as IngestPayload;
}
