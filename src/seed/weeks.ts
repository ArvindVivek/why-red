// The bundled sample weeks (design 7). Week A ships now. Week B is captured Dec 6-7 (WP-D3) and is never opened by
// anyone tuning the engine (CLAUDE.md rule 4), so until it lands its loader returns null and the page says so.
import type { IngestPayload, RunSource } from '../contracts';
import type { Truth } from '../eval/score';
import weekAPayloads from '../../seed/weekA/payloads.json';
import weekATruth from '../../seed/weekA.truth.json';
import weekAOneMore from '../../seed/weekA/oneMore.json';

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
  if (week === 'B') return null;
  return { week, source: 'weekA', payloads: weekAPayloads as IngestPayload[], truth: weekATruth as Truth };
}

/** "Send one more failure" (design 7): the next scheduled tsc failure, posted as live. */
export function oneMorePayload(): IngestPayload {
  return weekAOneMore as IngestPayload;
}
