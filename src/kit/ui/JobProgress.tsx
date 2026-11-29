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
}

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
 * Where the bar should be for a status. A running step counts as half done, so the bar moves as
 * soon as a step starts and finishes the step when the next one begins.
 */
export function targetFraction(s: JobStatus): number {
  if (s.status === 'done') return 1;
  if (s.total <= 0 || s.step <= 0) return 0;
  return Math.min(1, (Math.min(s.step, s.total) - 0.5) / s.total);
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

function JobProgressInner({ jobId, onDone }: JobProgressProps) {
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

  // The job's own words. Before the first answer there is nothing to say yet, so the line stays
  // empty (its height is reserved) while the bar shows indeterminate motion.
  const message = lost ? UNREACHABLE_MESSAGE : (status?.message ?? '');

  return (
    <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: space.s150 }} data-testid="kit-job-progress">
      <div style={{ display: 'flex', alignItems: 'center', gap: space.s100, minHeight: 20 }}>
        {done ? <span aria-hidden="true" style={{ display: 'inline-flex' }}><SuccessIcon label="" color={colors.iconSuccess} /></span> : null}
        {failed ? <span aria-hidden="true" style={{ display: 'inline-flex' }}><ErrorIcon label="" color={colors.iconDanger} /></span> : null}
        <div role="status" aria-live="polite" style={{ font: fonts.headingSmall, color: colors.text }}>{message}</div>
      </div>
      {status && status.step >= 1 && status.total >= 1 && !lost ? (
        <div style={{ font: fonts.small, color: colors.textSubtle }}>
          {`Step ${Math.min(status.step, status.total)} of ${status.total}`}
        </div>
      ) : null}
      {failed ? null : (
        <ProgressBar
          ariaLabel="Progress"
          value={shown}
          isIndeterminate={!status}
          appearance={done ? 'success' : 'default'}
        />
      )}
    </div>
  );
}
