// The Rovo action `why-is-my-build-red` (design 1.3 and 9). It returns the stored verdict through the same
// verdictViewFor() the sidebar uses, so its evidence text is the panel's, word for word. AI (Rovo) only relays it.
// The work item comes from the action's inputs or Jira's context; who is asking comes only from the Forge context,
// and the browse check runs as that user before anything is said.
import type { RunRecord } from '../contracts';
import type { VerdictView } from '../resolverContracts';
import { currentVerdictDeps, ISSUE_KEY, verdictViewFor, type VerdictDeps } from '../resolvers/verdictResolver';

export const ASK_FOR_KEY = 'Tell me a work item key, for example SHOP-142, or the link to a CI run.';
export const DENIED = 'I could not find that work item, or you cannot open it.';
export const RUN_NOT_SEEN = 'Why Red has not seen that CI run.';
export const RUN_NOT_LINKED = 'That CI run is not linked to a work item. A build is linked when its branch name or PR title contains the work item key.';
export const UNAVAILABLE = 'Could not load the build check. Try again in a moment.';

export function noBuilds(issueKey: string): string {
  return `No builds linked to this work item yet. A build is linked when its branch name or PR title contains ${issueKey}.`;
}

export interface WhyRedAnswer {
  /** What Rovo says. For a verdict it is the headline, the panel's evidence text and the next step. */
  message: string;
  issueKey: string | null;
  verdict: VerdictView['verdict'] | null;
  headline: string | null;
  /** Identical to the sidebar's evidenceText for the same run. */
  evidenceText: string | null;
  evidenceRunUrl: string | null;
  nextStep: string | null;
  causes: { title: string; kindLabel: string; jiraKey: string | null; evidenceText: string }[];
}

function plain(message: string, issueKey: string | null = null): WhyRedAnswer {
  return { message, issueKey, verdict: null, headline: null, evidenceText: null, evidenceRunUrl: null, nextStep: null, causes: [] };
}

/** The answer text for a ready view: the same three lines the panel shows, in the same words. */
export function messageFor(view: VerdictView): string {
  return [`${view.headline}.`, view.evidenceText, view.nextStep].filter((s): s is string => !!s).join(' ');
}

type Loose = Record<string, unknown> | undefined;

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
}

async function runByUrl(runUrl: string, deps: VerdictDeps): Promise<RunRecord | null> {
  const runs = await (await deps.getStore()).runs({});
  return runs.find((r) => r.runUrl === runUrl) ?? null;
}

export async function answerFor(payload: unknown, deps: VerdictDeps): Promise<WhyRedAnswer> {
  const p = payload as Loose;
  const ctx = p?.context as Loose;
  const contextKey = str(((ctx?.jira as Loose)?.issueKey)) ?? str(((ctx?.extension as Loose)?.issue as Loose)?.key);
  let issueKey = (str(p?.issueKey) ?? contextKey)?.toUpperCase() ?? null;
  const runUrl = str(p?.runUrl);
  try {
    if (!issueKey && runUrl) {
      const run = await runByUrl(runUrl, deps);
      if (!run) return plain(RUN_NOT_SEEN);
      if (!run.workItemKey) return plain(RUN_NOT_LINKED);
      issueKey = run.workItemKey;
    }
    if (!issueKey) return plain(ASK_FOR_KEY);
    if (!ISSUE_KEY.test(issueKey)) return plain(DENIED);
    const result = await verdictViewFor(issueKey, deps);
    if (result.kind === 'denied') return plain(DENIED);
    const view = result.view;
    if (view.state === 'none') return plain(noBuilds(issueKey), issueKey);
    return {
      message: messageFor(view),
      issueKey,
      verdict: view.verdict ?? null,
      headline: view.headline ?? null,
      evidenceText: view.evidenceText ?? null,
      evidenceRunUrl: view.evidenceRunUrl ?? null,
      nextStep: view.nextStep ?? null,
      causes: (view.causes ?? []).map((c) => ({ title: c.title, kindLabel: c.kindLabel, jiraKey: c.jiraKey, evidenceText: c.evidenceText })),
    };
  } catch (e) {
    console.error('[whyRed] action failed', issueKey, e);
    return plain(UNAVAILABLE, issueKey);
  }
}

/** The Forge handler (manifest `action` why-is-my-build-red, function why-red-fn). */
export async function whyRed(payload: unknown): Promise<WhyRedAnswer> {
  return answerFor(payload, currentVerdictDeps());
}
