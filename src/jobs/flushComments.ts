// The comment flush (design 3.3): posts one batched comment per cause whose 30-minute window has passed.
// Time here is event time: `nowIso` is the wall clock for the scheduled trigger and the newest event time for
// the seed job, so a replayed week batches the same way a live one does.
// The window rule itself is pendingComment in engine/issueRules, the same function the issue rules use.
import type { IssueAction, Store } from '../contracts';
import { pendingComment } from '../engine/issueRules';
import { applyComment, runsOfCause } from '../jira/comments';

type CommentAction = Extract<IssueAction, { type: 'comment' }>;

export interface FlushCtx { seeded?: boolean }
/** `posted`: comments written. `skipped`: causes with an issue that got none (nothing new, window open, error). */
export interface FlushResult { posted: number; skipped: number }

export async function flushDueComments(store: Store, nowIso: string, ctx: FlushCtx = {}): Promise<FlushResult> {
  const nowMs = Date.parse(nowIso);
  let posted = 0;
  let skipped = 0;
  for (const cause of await store.causes()) {
    if (cause.jiraKey === null) continue;
    const runs = await runsOfCause(store, cause);
    const failures = await store.failures({ causeId: cause.id });
    // The first comment (nothing posted yet) is due at once; later ones wait for the window to pass.
    const { runs: pending, due } = pendingComment(cause, runs, failures, cause.lastCommentEventAt, nowMs);
    if (!due) { skipped += 1; continue; }
    const action: CommentAction = {
      type: 'comment', causeId: cause.id, jiraKey: cause.jiraKey,
      runIds: pending.map((r) => r.id), throughEventAt: pending[pending.length - 1].startedAt,
    };
    if ((await applyComment(store, action, { cause, runs, seeded: ctx.seeded })) === 'posted') posted += 1;
    else skipped += 1;
  }
  return { posted, skipped };
}

/**
 * The scheduled-trigger handler (every 5 minutes). The lead wires `index.flushComments` to
 * `makeFlushComments(getStore)`; this module never binds a real store itself.
 */
export function makeFlushComments(
  getStore: () => Promise<Store>,
  deps: { now?: () => string } = {},
): () => Promise<FlushResult> {
  const now = deps.now ?? (() => new Date().toISOString());
  return async () => {
    try {
      return await flushDueComments(await getStore(), now());
    } catch (e) {
      // A scheduled trigger must not crash the whole invocation; the next tick tries again.
      console.error('flush-comments failed', e);
      return { posted: 0, skipped: 0 };
    }
  };
}
