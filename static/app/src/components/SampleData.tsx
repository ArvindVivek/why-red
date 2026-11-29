import { useState } from 'react';
import type { ReactNode } from 'react';
import ButtonModule from '@atlaskit/button/new';
import TooltipModule from '@atlaskit/tooltip';
import { JobProgress } from '@kit/ui';
import { invoke, reportError } from '../api';
import { unwrapDefault } from '../theme';

const Button = unwrapDefault(ButtonModule);
const Tooltip = unwrapDefault(TooltipModule);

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
}

/** Design 1.2 Setup (e): Load sample week, Load hold-out week, Send one more failure, Remove sample data. */
export function SampleData({ hasSampleData, isAdmin, onChanged, layout = 'rail', onGoToCi }: SampleDataProps) {
  const [jobId, setJobId] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const running = starting || jobId !== null;
  const busy = running || !isAdmin;

  const start = async (fn: string, payload?: Record<string, unknown>): Promise<void> => {
    setNote(null);
    setConfirmRemove(false);
    setStarting(true);
    try {
      const r = await invoke<{ jobId: string } | { allowed: false }>(fn, payload);
      if ('jobId' in r) setJobId(r.jobId);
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

  return (
    <div className="sc-stack" style={{ gap: 12 }} data-testid="sample-data">
      {jobId ? (
        <JobProgress jobId={jobId} onDone={(job) => {
          setJobId(null);
          if (job.status === 'failed') setNote({ ok: false, text: 'That did not finish. Try again.' });
          onChanged();
        }} />
      ) : null}
      {layout === 'empty' ? (
        <div className="sc-btns" style={{ justifyContent: 'center' }}>
          <AdminOnly isAdmin={isAdmin}>
            <Button appearance="primary" isDisabled={busy} onClick={week('A')}>Load sample week</Button>
          </AdminOnly>
          <Button isDisabled={running} onClick={() => onGoToCi?.()}>Add to your CI</Button>
        </div>
      ) : (
        <>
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
        </>
      )}
      {note ? <p className={note.ok ? 'sc-note' : 'sc-note warn'} role="status">{note.text}</p> : null}
    </div>
  );
}
