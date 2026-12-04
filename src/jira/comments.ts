// Posts one batched comment on a cause's Jira issue (design 4.4: at most one per cause per 30 minutes of event time).
import type { Cause, IssueAction, RunRecord, Store } from '../contracts';
import { commentTextFor } from '../engine/issueRules';
import { kit } from '../kitAdapter';
import { inSeedScope, issueExternalKey } from './issues';

type CommentAction = Extract<IssueAction, { type: 'comment' }>;

export interface CommentCtx {
  /** The cause row and the runs that its comment lists (see `runsOfCause`). */
  cause: Cause;
  runs: RunRecord[];
  seeded?: boolean;
}

/** 'skipped' means this window was already posted. */
export type CommentOutcome = 'posted' | 'skipped' | 'failed';

/** One comment per (cause, window end): the same action twice, or a retry after a crash, adds nothing. */
export function commentExternalKey(causeId: string, throughEventAt: string): string {
  return `${issueExternalKey(causeId)}:comment:${throughEventAt}`;
}

/**
 * Every run that can appear in a comment for this cause: its failing runs, plus the passing main run that fixed it
 * (a passing run has no failure rows, so it is found through the repos the cause touched).
 */
export async function runsOfCause(store: Store, cause: Cause): Promise<RunRecord[]> {
  const byId = new Map<string, RunRecord>();
  for (const signatureHash of cause.signatureHashes) {
    for (const r of await store.runs({ signatureHash })) byId.set(r.id, r);
  }
  for (const repo of new Set([...byId.values()].map((r) => r.repo))) {
    for (const r of await store.runs({ repo })) byId.set(r.id, r);
  }
  return [...byId.values()];
}

export async function applyComment(store: Store, action: CommentAction, ctx: CommentCtx): Promise<CommentOutcome> {
  const { cause } = ctx;
  try {
    // Already posted through this time (a second call, or a replay): do nothing, not even a Jira call. The row is
    // read fresh, because the caller's copy may predate the first post.
    const last = ((await store.causes()).find((c) => c.id === cause.id) ?? cause).lastCommentEventAt;
    if (last !== null && Date.parse(last) >= Date.parse(action.throughEventAt)) return 'skipped';
    const text = commentTextFor(action, cause, ctx.runs);
    if (text === '') return 'skipped';
    // A cause with a sample-week run had its issue filed by the seed job, inside the seed tag. The scheduled flush
    // passes no seeded flag, so without the runs check its comment looked for the parent outside the tag and failed
    // every 5 minutes (live, 2026-12-04, after "Send one more failure").
    const seeded = cause.simulated || ctx.seeded === true || ctx.runs.some((r) => r.source !== 'live');
    await inSeedScope(seeded, () => kit().ensureComment(
      commentExternalKey(cause.id, action.throughEventAt), issueExternalKey(cause.id), text,
    ));
    await store.logComment(cause.id, action.throughEventAt, action.runIds.length);
    return 'posted';
  } catch (e) {
    // Not logged as posted, so the next flush retries; the external key makes that retry safe.
    console.error(`jira: comment on cause ${cause.id} failed`, e);
    return 'failed';
  }
}
