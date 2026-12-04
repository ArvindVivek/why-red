// The collapsed sidebar's lozenge (design 1.1 option A, proven by spike SC2). Jira calls this once per work item
// view; it reads only the stored verdict, so it is fast and never calls the graph. A reload shows a new state.
import type { Verdict } from '../contracts';
import { currentVerdictDeps, HEADLINES, ISSUE_KEY, issueKeyFromContext, type VerdictDeps } from './verdictResolver';

/** The section's label, shown with or without a lozenge. */
export const SECTION_LABEL = 'Build check';

/** Lozenge appearance per verdict (design 1.1): green for both clear states, yellow "moved" for possibly yours. */
export const LOZENGE_TYPE: Readonly<Record<Verdict['verdict'], 'success' | 'moved'>> = {
  not_yours: 'success',
  possibly_yours: 'moved',
  passing: 'success',
};

export interface DynamicProperties {
  label: string;
  status?: { type: 'lozenge'; value: { label: string; type: 'success' | 'moved' } };
}

const PLAIN: DynamicProperties = { label: SECTION_LABEL };

/** The issue key from the dynamicProperties payload: SC2 found it at `extension.issue.key`. */
function keyFrom(payload: unknown): string | null {
  const p = payload as Record<string, unknown> | undefined;
  return issueKeyFromContext(p) ?? issueKeyFromContext(p?.context);
}

/**
 * No builds, no access or any failure shows the plain label with no lozenge (SC2: leaving status out clears one
 * shown before). The browse check runs before any read, so a user who cannot open the work item learns nothing.
 */
export async function dynamicPropertiesFor(payload: unknown, deps: Pick<VerdictDeps, 'canBrowse' | 'getStore'>): Promise<DynamicProperties> {
  const key = keyFrom(payload);
  if (!key || !ISSUE_KEY.test(key)) return PLAIN;
  try {
    if (!(await deps.canBrowse(key))) return PLAIN;
    const v = await (await deps.getStore()).latestVerdict(key);
    if (!v) return PLAIN;
    return { label: SECTION_LABEL, status: { type: 'lozenge', value: { label: HEADLINES[v.verdict], type: LOZENGE_TYPE[v.verdict] } } };
  } catch (e) {
    console.error('[verdict] dynamicProperties failed', key, e);
    return PLAIN;
  }
}

/** The Forge handler (manifest `jira:issueContext` dynamicProperties.function). */
export async function verdictDynamic(payload: unknown): Promise<DynamicProperties> {
  return dynamicPropertiesFor(payload, currentVerdictDeps());
}
