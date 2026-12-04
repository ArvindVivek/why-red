// The comment flush (design 3.3): posts one batched comment per cause whose 30-minute window has passed.
// Time here is event time: `nowIso` is the wall clock for the scheduled trigger and the newest event time for
// the seed job, so a replayed week batches the same way a live one does.
// The window rule itself is pendingComment in engine/issueRules, the same function the issue rules use.
//
// Forge SQL is metered (100,000 requests a month), and one pass costs about 6 queries per cause with an issue
// (29 for the sample week). Run every five minutes, that alone was about 8,300 requests a day per site. So the
// scheduled flush runs only while a KVS mark says comments may be due: every job that changes causes sets it
// (markCommentsDue), and the flush clears it once nothing is left waiting for its window.
import type { IssueAction, Store } from '../contracts';
import { pendingComment } from '../engine/issueRules';
import { applyComment, runsOfCause } from '../jira/comments';
import type { SettingsKvs } from '../settings';

type CommentAction = Extract<IssueAction, { type: 'comment' }>;

export interface FlushCtx { seeded?: boolean }
/** `posted`: comments written. `skipped`: causes with an issue that got none (nothing new, window open, error). */
export interface FlushResult { posted: number; skipped: number }

/** KVS key: present while a comment may be due. Its value is the time it was set (ISO). */
export const COMMENTS_DUE_KEY = 'sc:comments-due';

/** Called by every job that changed causes, so the next scheduled flush runs. */
export async function markCommentsDue(kv: SettingsKvs, nowIso: string = new Date().toISOString()): Promise<void> {
  await kv.set(COMMENTS_DUE_KEY, nowIso);
}

/** One pass. `settled`: no cause is waiting for its window and no post failed, so a later pass has nothing to do. */
async function flushPass(store: Store, nowIso: string, ctx: FlushCtx): Promise<FlushResult & { settled: boolean }> {
  const nowMs = Date.parse(nowIso);
  let posted = 0;
  let skipped = 0;
  let settled = true;
  for (const cause of await store.causes()) {
    if (cause.jiraKey === null) continue;
    const runs = await runsOfCause(store, cause);
    const failures = await store.failures({ causeId: cause.id });
    // The first comment (nothing posted yet) is due at once; later ones wait for the window to pass.
    const { runs: pending, due } = pendingComment(cause, runs, failures, cause.lastCommentEventAt, nowMs);
    if (!due) {
      if (pending.length > 0) settled = false;
      skipped += 1;
      continue;
    }
    const action: CommentAction = {
      type: 'comment', causeId: cause.id, jiraKey: cause.jiraKey,
      runIds: pending.map((r) => r.id), throughEventAt: pending[pending.length - 1].startedAt,
    };
    const outcome = await applyComment(store, action, { cause, runs, seeded: ctx.seeded });
    if (outcome === 'posted') posted += 1;
    else {
      if (outcome === 'failed') settled = false;
      skipped += 1;
    }
  }
  return { posted, skipped, settled };
}

export async function flushDueComments(store: Store, nowIso: string, ctx: FlushCtx = {}): Promise<FlushResult> {
  const { posted, skipped } = await flushPass(store, nowIso, ctx);
  return { posted, skipped };
}

/**
 * The scheduled-trigger handler (every 5 minutes). The lead wires `index.flushComments` to
 * `makeFlushComments(getStore, { kv })`; this module never binds a real store itself. With `kv`, a tick with no
 * mark costs one KVS read and no SQL; without it (tests of the pass itself) every tick runs.
 */
export function makeFlushComments(
  getStore: () => Promise<Store>,
  deps: { now?: () => string; kv?: SettingsKvs } = {},
): () => Promise<FlushResult> {
  const now = deps.now ?? (() => new Date().toISOString());
  return async () => {
    try {
      const mark = deps.kv ? await deps.kv.get(COMMENTS_DUE_KEY) : true;
      if (mark === undefined || mark === null) return { posted: 0, skipped: 0 };
      const { posted, skipped, settled } = await flushPass(await getStore(), now(), {});
      // Clear only the mark this pass saw: a job that set a newer one meanwhile keeps the next tick running.
      if (deps.kv && settled && (await deps.kv.get(COMMENTS_DUE_KEY)) === mark) await deps.kv.delete(COMMENTS_DUE_KEY);
      return { posted, skipped };
    } catch (e) {
      // A scheduled trigger must not crash the whole invocation; the next tick tries again.
      console.error('flush-comments failed', e);
      return { posted: 0, skipped: 0 };
    }
  };
}
