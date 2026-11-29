// Creates the one Jira issue for a cause (design 3.3, "Jira create guard"). Never throws to the caller: a Jira
// failure marks the cause 'failed' and the next run retries.
import type { Cause, IssueAction, Store } from '../contracts';
import { BRAND } from '../brand';
import { kit } from '../kitAdapter';
import { toAdf } from './adf';
import { jiraIssueKeyOf } from './baseUrl';

type CreateAction = Extract<IssueAction, { type: 'create' }>;

export interface CreateCtx {
  projectKey: string;
  /** "Bug" if the project has it, otherwise "Task" (design 4.4); the caller picks. */
  issueType: string;
  /** True while the seed job runs, so the issue carries the sample-data tag even if the cause row does not. */
  seeded?: boolean;
}

/** 'skipped' means another worker holds the claim, the cause is gone, or it already has an issue. */
export type CreateOutcome = 'created' | 'skipped' | 'failed';

export const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

/**
 * The kit's idempotency key for a cause's issue. A retry after a crash passes the same key, so the kit hands back
 * the issue it already made instead of creating a second one. It is also the label `sc-cause-{id}` (design 4.4).
 */
export function issueExternalKey(causeId: string): string {
  return `${BRAND.causeLabelPrefix}${causeId}`;
}

/** Sample-data issues are made (and later found again for comments) under the kit's seed tag. */
export function inSeedScope<T>(seeded: boolean, fn: () => Promise<T>): Promise<T> {
  return seeded ? kit().withSeedTag(BRAND.seedTag, fn) : fn();
}

export function issueLabels(cause: Pick<Cause, 'id' | 'simulated'>, seeded: boolean): string[] {
  const labels = [BRAND.issueLabel, issueExternalKey(cause.id)];
  if (seeded) labels.push(BRAND.seedTag);
  return labels;
}

export async function applyCreate(store: Store, action: CreateAction, ctx: CreateCtx): Promise<CreateOutcome> {
  const { causeId } = action;
  try {
    const cause = (await store.causes()).find((c) => c.id === causeId);
    if (!cause) {
      console.error(`jira: create for unknown cause ${causeId}`);
      return 'skipped';
    }
    // The claim must win before any Jira call; the loser does nothing.
    if (!(await store.claimJiraCreate(causeId))) return 'skipped';
    return await createClaimed(store, cause, action, ctx);
  } catch (e) {
    console.error(`jira: create for cause ${causeId} failed before the claim`, e);
    return 'failed';
  }
}

/**
 * The description already lists the failures up to `throughEventAt`, so the first comment must start after them.
 * Zero runs: nothing was posted. A failure here must not undo the created issue, so it is logged only.
 */
async function logBaseline(store: Store, causeId: string, action: CreateAction): Promise<void> {
  try {
    await store.logComment(causeId, action.throughEventAt, 0);
  } catch (e) {
    console.error(`jira: could not record the comment baseline for cause ${causeId}`, e);
  }
}

async function createClaimed(store: Store, cause: Cause, action: CreateAction, ctx: CreateCtx): Promise<CreateOutcome> {
  const seeded = cause.simulated || ctx.seeded === true;
  try {
    // The kit turns `description` into one paragraph per line, which would flatten the bullets and code block.
    // `extra` is passed to Jira unchanged, so the rich ADF travels there and `description` stays unset.
    const created = await inSeedScope(seeded, () => kit().ensureIssue(issueExternalKey(cause.id), {
      projectKey: ctx.projectKey,
      issueType: ctx.issueType,
      summary: action.summary,
      labels: issueLabels(cause, seeded),
      extra: { description: toAdf(action.description) },
    }));
    // The kit returns Jira's numeric issue id; the cause card and graph need the key ("SHOP-12").
    const key = ISSUE_KEY.test(created) ? created : await jiraIssueKeyOf(created);
    await store.setJiraKey(cause.id, key, 'created');
    await logBaseline(store, cause.id, action);
    return 'created';
  } catch (e) {
    console.error(`jira: create for cause ${cause.id} failed`, e);
    try {
      await store.setJiraKey(cause.id, null, 'failed');
    } catch (e2) {
      console.error(`jira: could not mark cause ${cause.id} as failed`, e2);
    }
    return 'failed';
  }
}
