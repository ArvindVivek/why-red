import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Button from '@atlaskit/button/new';
import Tooltip from '@atlaskit/tooltip';
import { JobProgress } from '@kit/ui';
import { invoke, reportError } from '../api';

type Week = 'A' | 'B';

export const ADMIN_ONLY_TIP = 'Only a Jira admin can load or remove sample data.';

/** A disabled button gets no pointer events, so the tooltip sits on a focusable wrapper. */
function AdminOnly({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) {
  if (isAdmin) return <>{children}</>;
  return (
    <Tooltip content={ADMIN_ONLY_TIP}>
      <span tabIndex={0} aria-label={ADMIN_ONLY_TIP} style={{ display: 'inline-flex' }}>{children}</span>
    </Tooltip>
  );
}

export interface SampleDataProps {
  hasSampleData: boolean;
  /** Only a Jira admin may run these; the resolver refuses everyone else too. */
  isAdmin: boolean;
  /** Called after any change, so the page loads the new numbers. */
  onChanged: () => void;
  /** `empty` is the no-data state: just the two first steps. `rail` is the full set in Setup. */
  layout?: 'rail' | 'empty';
  onGoToCi?: () => void;
  /**
   * True while the page's other set of these buttons is loading or removing data. The empty page shows two sets
   * (one in the empty state, one in Setup), and a second load on top of a running one must not start.
   */
  locked?: boolean;
  /** Tells the page when this set starts and stops a load, so it can lock the other set. */
  onRunningChange?: (running: boolean) => void;
  /**
   * Picks up the caller's running Load or Remove on mount, so a reload shows its progress and keeps the buttons
   * locked. Only one set on the page resumes, or the job would show twice.
   */
  resume?: boolean;
  /**
   * Where a running Load or Remove shows its progress in the rail layout: the top of the main column, so the page's
   * half-loaded numbers read as in progress and the bar is in view after a reload. Without it, the rail shows it.
   */
  progressSlot?: HTMLElement | null;
  /** Tells the caller which job runs (null when none), so the Setup row can say "Loading" instead of "Loaded". */
  onJobChange?: (kind: SampleJobKind | null) => void;
}

export type SampleJobKind = 'load' | 'remove';

/** The heading over the top-of-page progress. */
/** What the progress says while the job is queued (kit v0.3.3 waitingLabel): it names the first step. */
export const WAITING_LABEL: Record<SampleJobKind, string> = {
  load: 'Starting: reading the first sample builds…',
  remove: 'Starting: removing the sample builds and issues…',
};

export const JOB_TITLE: Record<SampleJobKind, string> = {
  load: 'Loading sample data',
  remove: 'Removing sample data',
};

/** Design 1.2 Setup (e): Load sample week, Load hold-out week, Send one more failure, Remove sample data. */
export function SampleData({ hasSampleData, isAdmin, onChanged, layout = 'rail', onGoToCi, locked = false, onRunningChange, resume = false, progressSlot = null, onJobChange }: SampleDataProps) {
  const [job, setJob] = useState<{ id: string; kind: SampleJobKind } | null>(null);
  const jobId = job?.id ?? null;
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const running = starting || jobId !== null;
  const busy = running || locked || !isAdmin;

  // Report only real changes: a set that mounts idle must not clear the lock the other set is holding.
  const told = useRef(false);
  const tell = useRef(onRunningChange);
  useEffect(() => { tell.current = onRunningChange; });
  useEffect(() => {
    if (told.current === running) return;
    told.current = running;
    tell.current?.(running);
  }, [running]);
  // Loading the week replaces the empty state (and this set with it), so let go of the lock on the way out.
  useEffect(() => () => { if (told.current) tell.current?.(false); }, []);

  const tellJob = useRef(onJobChange);
  useEffect(() => { tellJob.current = onJobChange; });
  const jobKind = job?.kind ?? null;
  useEffect(() => { tellJob.current?.(jobKind); }, [jobKind]);
  useEffect(() => () => tellJob.current?.(null), []);

  useEffect(() => {
    if (!resume) return undefined;
    let live = true;
    invoke<{ jobId?: string | null; kind?: SampleJobKind }>('activeSampleJob').then((r) => {
      const found = r?.jobId;
      if (!live || typeof found !== 'string' || found === '') return;
      setJob((cur) => cur ?? { id: found, kind: r.kind === 'remove' ? 'remove' : 'load' });
    }, (e: unknown) => reportError('activeSampleJob', e));
    return () => { live = false; };
  }, [resume]);

  const start = async (fn: 'startSeed' | 'removeSample', payload?: Record<string, unknown>): Promise<void> => {
    setNote(null);
    setConfirmRemove(false);
    setStarting(true);
    try {
      const r = await invoke<{ jobId: string } | { allowed: false }>(fn, payload);
      if ('jobId' in r) setJob({ id: r.jobId, kind: fn === 'removeSample' ? 'remove' : 'load' });
    } catch (e) {
      reportError(fn, e);
      setNote({ ok: false, text: 'That did not start. Try again.' });
    } finally {
      setStarting(false);
    }
  };

  const oneMore = async (): Promise<void> => {
    setNote(null);
    setStarting(true);
    try {
      const r = await invoke<{ ok: boolean; message: string }>('sendOneMore');
      setNote({ ok: r.ok, text: r.message });
      if (r.ok) onChanged();
    } catch (e) {
      reportError('sendOneMore', e);
      setNote({ ok: false, text: 'That did not go through. Try again.' });
    } finally {
      setStarting(false);
    }
  };

  const week = (w: Week) => () => { void start('startSeed', { week: w }); };

  const progress = job ? (
    <JobProgress jobId={job.id} waitingLabel={WAITING_LABEL[job.kind]} onDone={(done) => {
      setJob(null);
      if (done.status === 'failed') setNote({ ok: false, text: 'That did not finish. Try again.' });
      onChanged();
    }} />
  ) : null;

  if (layout === 'empty') {
    return (
      <div className="sc-stack" style={{ gap: 12, alignItems: 'center' }} data-testid="sample-data">
        {/* While the week loads, the progress takes the buttons' place: there is nothing else to press. */}
        {progress ? <div className="sc-empty-progress">{progress}</div> : (
          <div className="sc-btns" style={{ justifyContent: 'center' }}>
            <AdminOnly isAdmin={isAdmin}>
              <Button appearance="primary" isDisabled={busy} onClick={week('A')}>Load sample week</Button>
            </AdminOnly>
            <Button isDisabled={running || locked} onClick={() => onGoToCi?.()}>Add to your CI</Button>
          </div>
        )}
        {isAdmin ? null : <p className="sc-sub">{ADMIN_ONLY_TIP}</p>}
        {note ? <p className={note.ok ? 'sc-note' : 'sc-note warn'} role="status">{note.text}</p> : null}
      </div>
    );
  }

  // With a slot, the progress moves to the top of the main column as one slim strip: one line (title, the job's own
  // words, "Step N of M") over the kit's bar. The row keeps a pointer.
  const atTop = job && progressSlot ? createPortal(
    <section className="sc-job-bar" aria-label={JOB_TITLE[job.kind]} data-testid="sample-job-bar">
      <h2 className="sc-job-title">{JOB_TITLE[job.kind]}</h2>
      {progress}
    </section>,
    progressSlot,
  ) : null;

  return (
    <div className="sc-stack" style={{ gap: 12 }} data-testid="sample-data">
      {atTop}
      {job && atTop ? <p className="sc-note" role="status">{JOB_TITLE[job.kind]}. Its progress shows at the top of the page.</p> : progress}
      <p className="sc-sub">
        The sample week is real failure logs from eight sample repos, replayed as one week. The hold-out week is a second set of real
        failure logs, with causes the rules had never seen.
      </p>
      <div className="sc-btns">
        <AdminOnly isAdmin={isAdmin}><Button isDisabled={busy} onClick={week('A')}>Load sample week</Button></AdminOnly>
        <AdminOnly isAdmin={isAdmin}><Button isDisabled={busy} onClick={week('B')}>Load hold-out week</Button></AdminOnly>
        <AdminOnly isAdmin={isAdmin}>
          <Button isDisabled={busy || !hasSampleData} onClick={() => { void oneMore(); }}>Send one more failure</Button>
        </AdminOnly>
        <AdminOnly isAdmin={isAdmin}>
          <Button appearance="subtle" isDisabled={busy || !hasSampleData} onClick={() => setConfirmRemove(true)}>Remove sample data</Button>
        </AdminOnly>
      </div>
      {isAdmin ? null : <p className="sc-sub">{ADMIN_ONLY_TIP}</p>}
      {confirmRemove ? (
        <div className="sc-note warn sc-stack" role="alertdialog" aria-label="Remove sample data">
          <span>Remove all sample data and the Jira issues made from it?</span>
          <div className="sc-btns">
            <Button appearance="danger" onClick={() => { void start('removeSample'); }}>Remove</Button>
            <Button onClick={() => setConfirmRemove(false)}>Keep it</Button>
          </div>
        </div>
      ) : null}
      {note ? <p className={note.ok ? 'sc-note' : 'sc-note warn'} role="status">{note.text}</p> : null}
    </div>
  );
}
