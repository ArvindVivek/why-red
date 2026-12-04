import { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import ProgressBar from '@atlaskit/progress-bar';
import ErrorIconModule from '@atlaskit/icon/core/status-error';
import SuccessIconModule from '@atlaskit/icon/core/status-success';
import type { JobStatus } from '../types';
import { colors, fonts, panel, space, unwrapDefault, useReducedMotion } from './theme';

const ErrorIcon = unwrapDefault(ErrorIconModule);
const SuccessIcon = unwrapDefault(SuccessIconModule);
import { usePoll } from './usePoll';

export interface JobProgressProps {
  jobId: string;
  /**
   * Called once, with the job's full final status, when it finishes either way: `job.status` is
   * 'done' (and `job.state` holds what the last step returned) or 'failed'. If the app cannot be
   * reached for long enough, it is called with a 'failed' job carrying the plain "lost touch" message.
   */
  onDone: (job: JobStatus) => void;
  /**
   * v0.2.4. Leave out the "Step N of M" line, for a job whose own messages count its progress
   * ("Drafting answers: 27 of 40") or whose step list is padded to a fixed length. The bar moves by
   * the job's own counts when a step passes them to ctx.progress (v0.2.5), else by step.
   */
  hideSteps?: boolean;
  /**
   * v0.3.3. The words shown while the job waits for its first step: before the first poll answers,
   * and while it is queued at step 0 (a queue push can take 25 s after a deploy). Defaults to
   * WAITING_LABEL. The bar moves without a value until the first step starts.
   */
  waitingLabel?: string;
}

/** v0.3.3. What a job waiting for its first step says, unless the app passes `waitingLabel`. */
export const WAITING_LABEL = 'Waiting to start…';

// How long the bar takes to glide to a new value. Long enough to read as motion, short enough
// that it never trails a step by more than a poll.
export const BAR_EASE_MS = 600;
// How often the glide updates (about 60 frames a second).
const BAR_FRAME_MS = 16;
// When we cannot reach the app at all. Plain copy; the detail is already in the console.
const UNREACHABLE_MESSAGE = 'We lost touch with this task. Please try again.';

function isJobStatus(v: unknown): v is JobStatus {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    (s.status === 'queued' || s.status === 'running' || s.status === 'done' || s.status === 'failed') &&
    typeof s.step === 'number' && typeof s.total === 'number' && typeof s.message === 'string'
  );
}

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

/**
 * Where the bar should be for a status. `step` counts the finished steps (the 0-based index of the
 * step running or next up). A running step counts as half done, so the bar moves as soon as a step
 * starts; between steps (queued) the bar sits at the finished steps. When the job reports its own
 * counts (v0.2.5, ctx.progress), the bar shows done of total instead.
 */
export function targetFraction(s: JobStatus): number {
  if (s.status === 'done') return 1;
  const p = s.progress;
  if (p && typeof p.done === 'number' && typeof p.total === 'number' && p.total >= 1) {
    return Math.min(1, Math.max(0, p.done / p.total));
  }
  if (s.total <= 0) return 0;
  const finished = Math.min(Math.max(0, s.step), s.total);
  return Math.min(1, (finished + (s.status === 'running' ? 0.5 : 0)) / s.total);
}

/**
 * v0.2.7. The line under the message: the number of the step running (or next up), which is the
 * finished steps plus one, capped at total; "Done" once finished. v0.2.6 and earlier printed the
 * finished count, so the line read "Step 1 of 6" while step 2 ran. Null before the first step
 * starts, when the job reports no steps, and after a failure (the message says what happened).
 */
export function stepLine(s: JobStatus): string | null {
  if (s.total < 1) return null;
  if (s.status === 'done') return 'Done';
  if (s.status === 'failed') return null;
  if (s.status === 'queued' && s.step <= 0) return null;
  return `Step ${Math.min(Math.max(0, s.step) + 1, s.total)} of ${s.total}`;
}

/**
 * v0.3.3. True while the job has not started its first step: no answer yet, or queued at step 0.
 * A job queued between later steps is not waiting; its bar holds the finished steps.
 */
export function isWaiting(s: JobStatus | null): boolean {
  return s === null || (s.status === 'queued' && s.step <= 0);
}

/** Glides `shown` toward `target`; with reduced motion it follows at once. */
function useEasedValue(target: number, reduced: boolean): number {
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);

  useEffect(() => {
    const set = (v: number): void => { shownRef.current = v; setShown(v); };
    if (reduced) { set(target); return; }
    const from = shownRef.current;
    if (from === target) return;
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = (): void => {
      const t = Math.min(1, (Date.now() - startedAt) / BAR_EASE_MS);
      set(t >= 1 ? target : from + (target - from) * easeOutCubic(t));
      if (t < 1) timer = setTimeout(frame, BAR_FRAME_MS);
    };
    timer = setTimeout(frame, BAR_FRAME_MS);
    return () => { if (timer !== undefined) clearTimeout(timer); };
  }, [target, reduced]);

  return shown;
}

/** Step message, "Step N of M" and an eased bar for a background job. Polls `kit.getJob`. */
export function JobProgress(props: JobProgressProps) {
  // Keyed by job so a new job starts from a clean slate (no stale step, bar or finished flag).
  return <JobProgressInner key={props.jobId} {...props} />;
}

function JobProgressInner({ jobId, onDone, hideSteps = false, waitingLabel }: JobProgressProps) {
  const [status, setStatus] = useState<JobStatus | null>(null);
  // The bar only moves forward, even if a late poll reports an earlier step.
  const [fraction, setFraction] = useState(0);
  const [lost, setLost] = useState(false);
  const reduced = useReducedMotion();

  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; });
  const finished = useRef(false);

  const finish = (job: JobStatus): void => {
    if (finished.current) return;
    finished.current = true;
    onDoneRef.current(job);
  };
  const lastStatus = useRef<JobStatus | null>(null);

  usePoll<JobStatus>({
    resetKey: jobId,
    poll: async () => {
      const result: unknown = await invoke('kit.getJob', { jobId });
      if (!isJobStatus(result)) throw new Error('kit.getJob returned an unexpected shape');
      return result;
    },
    onResult: (s) => {
      lastStatus.current = s;
      setStatus(s);
      setFraction((prev) => Math.max(prev, targetFraction(s)));
      if (s.status === 'done' || s.status === 'failed') { finish(s); return true; }
      return false;
    },
    onGiveUp: () => {
      setLost(true);
      // No final status ever arrived, so report a failed one built from the last status we saw.
      const last = lastStatus.current;
      finish({ status: 'failed', step: last?.step ?? 0, total: last?.total ?? 0, message: UNREACHABLE_MESSAGE });
    },
  });

  const failed = lost || status?.status === 'failed';
  const done = status?.status === 'done';
  const shown = useEasedValue(fraction, reduced);

  // v0.3.3: until the first step starts, a waiting label and a bar in motion, so the box is never
  // blank. Then the job's own words.
  const waiting = !lost && isWaiting(status);
  const label = waitingLabel !== undefined && waitingLabel.trim() !== '' ? waitingLabel : WAITING_LABEL;
  const message = lost ? UNREACHABLE_MESSAGE : waiting ? label : (status?.message ?? '');
  const line = !hideSteps && status && !lost ? stepLine(status) : null;
  // While waiting, keep the "Step N of M" row's height so nothing moves when step 1 arrives. A job
  // known to have no steps never shows that row, so nothing is held for it.
  const holdLine = !hideSteps && waiting && (status === null || status.total >= 1);

  return (
    <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: space.s150 }} data-testid="kit-job-progress">
      <div style={{ display: 'flex', alignItems: 'center', gap: space.s100, minHeight: 20 }}>
        {done ? <span aria-hidden="true" style={{ display: 'inline-flex' }}><SuccessIcon label="" color={colors.iconSuccess} /></span> : null}
        {failed ? <span aria-hidden="true" style={{ display: 'inline-flex' }}><ErrorIcon label="" color={colors.iconDanger} /></span> : null}
        <div role="status" aria-live="polite" style={{ font: fonts.headingSmall, color: colors.text }}>{message}</div>
      </div>
      {line !== null ? (
        <div style={{ font: fonts.small, color: colors.textSubtle }}>{line}</div>
      ) : holdLine ? (
        <div aria-hidden="true" data-testid="kit-job-step-placeholder" style={{ font: fonts.small, color: colors.textSubtle }}>{' '}</div>
      ) : null}
      {failed ? null : (
        <ProgressBar
          ariaLabel="Progress"
          value={shown}
          isIndeterminate={waiting}
          appearance={done ? 'success' : 'default'}
        />
      )}
    </div>
  );
}
