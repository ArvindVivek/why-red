import { useId, useState, type ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import ChevronDown from '@atlaskit/icon/core/chevron-down';
import ChevronRight from '@atlaskit/icon/core/chevron-right';
import { LimitsLine } from '@kit/ui';
import type { Overview, SetupView } from '../../../../src/resolverContracts';
import { SAMPLE_KEY_PREFIX } from '../../../../src/seed/rewriteKeys';
import { invoke, reportError } from '../api';
import { CiSnippets } from './CiSnippets';
import { ConnectCard } from './ConnectCard';
import { SampleData, type SampleJobKind } from './SampleData';

type RowId = 'ci' | 'rovo' | 'ai' | 'jira' | 'sample';

/**
 * The Jira row's summary. The sample week files its issues into its own SHOP project and never sets the site's
 * project (seedJob.ts), so with sample data on the page and nothing set the row names both, or it would read as
 * broken next to SHOP issues.
 */
export function jiraLine(saved: { projectKey: string; issueType: string }, hasSampleData: boolean): string {
  if (saved.projectKey && saved.issueType) return `${saved.projectKey} · ${saved.issueType}`;
  return hasSampleData ? `Sample issues go to ${SAMPLE_KEY_PREFIX}. Yours: not set yet` : 'Not set yet';
}

/** The Sample data row's summary: a running job wins over what is stored, so a half-loaded week never reads "Loaded". */
export function sampleSummary(job: SampleJobKind | null, hasSampleData: boolean): string {
  if (job === 'load') return 'Loading…';
  if (job === 'remove') return 'Removing…';
  return hasSampleData ? 'Loaded' : 'Not loaded';
}

export interface SetupPanelProps {
  setup: SetupView;
  overview: Overview;
  onChanged: () => void;
  /** False on a site with no builds, where the page itself shows the CI step (CiCard) and this panel does not repeat it. */
  showCi?: boolean;
  /** True when today's AI limit is used up. The page already shows the notice, so this panel keeps only the kit's plain line. */
  aiCapped?: boolean;
  /** See SampleData: the page's two sets of sample buttons share one lock. */
  sampleLocked?: boolean;
  onSampleRunning?: (running: boolean) => void;
  /** This panel's Sample data set picks up a running Load or Remove after a reload (the empty page's set does otherwise). */
  resumeSample?: boolean;
  /** The top of the main column, where a running Load or Remove shows its progress (SampleData `progressSlot`). */
  progressSlot?: HTMLElement | null;
}

interface PartProps { title: string; summary: string; open: boolean; onToggle: () => void; children: ReactNode }

/**
 * One row of Setup. Closed, it is a single line: the name and where things stand ("SHOP · Bug"). The body stays
 * mounted while closed, so a sample load that is running keeps its progress when the row is closed and reopened.
 */
function Part({ title, summary, open, onToggle, children }: PartProps) {
  const uid = useId();
  return (
    <section className="sc-part">
      <h3>
        <button type="button" className="sc-part-btn" aria-expanded={open} aria-controls={`${uid}-b`}
          aria-labelledby={`${uid}-t`} aria-describedby={`${uid}-s`} onClick={onToggle}>
          <span className="sc-part-chevron" aria-hidden="true">{open ? <ChevronDown label="" /> : <ChevronRight label="" />}</span>
          <span id={`${uid}-t`} className="sc-part-title">{title}</span>
          <span id={`${uid}-s`} className="sc-part-sum">{summary}</span>
        </button>
      </h3>
      <div id={`${uid}-b`} className="sc-part-body" role="group" aria-labelledby={`${uid}-t`} hidden={!open}>{children}</div>
    </section>
  );
}

/**
 * Design 1.2 Setup: (a) CI, (b) Connect, (c) AI switch, (d) Jira project and issue type, (e) sample data. These are
 * jobs an admin does once, so each is a closed row under the proof and the causes keep the page. On a site with no
 * builds the CI step is the one thing to do, so the page shows it in the main column and this panel leaves it out.
 */
export function SetupPanel({ setup, overview, onChanged, showCi = true, aiCapped = false, sampleLocked = false, onSampleRunning, resumeSample = false, progressSlot = null }: SetupPanelProps) {
  const [sampleJob, setSampleJob] = useState<SampleJobKind | null>(null);
  const [aiMode, setAiMode] = useState(setup.aiMode);
  const [projectKey, setProjectKey] = useState(setup.projectKey ?? '');
  const [issueType, setIssueType] = useState(setup.issueTypeName ?? '');
  const [saved, setSaved] = useState({ projectKey: setup.projectKey ?? '', issueType: setup.issueTypeName ?? '' });
  const [note, setNote] = useState<{ ok: boolean; text: string; row: 'ai' | 'jira' } | null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<Record<RowId, boolean>>({ ci: false, rovo: false, ai: false, jira: false, sample: false });
  const keyId = useId();
  const typeId = useId();

  const toggle = (row: RowId) => () => setOpen((o) => ({ ...o, [row]: !o[row] }));

  // The answer shows in the row that was used: the AI switch and the Jira fields save through the same call.
  const save = async (next: { aiMode: 'ai' | 'rules' }, row: 'ai' | 'jira'): Promise<void> => {
    setSaving(true);
    setNote(null);
    try {
      const v = await invoke<SetupView>('saveSettings', { projectKey, issueTypeName: issueType, aiMode: next.aiMode });
      setAiMode(v.aiMode);
      setSaved({ projectKey: v.projectKey ?? '', issueType: v.issueTypeName ?? '' });
      setNote({ ok: true, text: 'Saved.', row });
    } catch (e) {
      reportError('saveSettings', e);
      setNote({ ok: false, text: 'Could not save. Try again.', row });
    } finally {
      setSaving(false);
    }
  };
  const noteFor = (row: 'ai' | 'jira'): ReactNode =>
    note?.row === row ? <p className={note.ok ? 'sc-note' : 'sc-note warn'} role="status">{note.text}</p> : null;

  const aiSummary = aiCapped ? "Today's limit is used up" : aiMode === 'ai' ? 'On' : 'Rules only';
  const jiraSummary = jiraLine(saved, overview.hasSampleData);

  return (
    <section className="sc-card sc-setup" aria-label="Setup" data-testid="setup-panel">
      <h2 className="sc-section-title">Setup</h2>
      {showCi ? (
        <Part title="Add to your CI" open={open.ci} onToggle={toggle('ci')}
          summary={overview.source === 'live' ? 'Builds are arriving' : 'No builds from your CI yet'}>
          <CiSnippets setup={setup} />
        </Part>
      ) : null}
      {overview.connection.connected ? (
        <Part title="Search in Rovo" summary="On" open={open.rovo} onToggle={toggle('rovo')}>
          <ConnectCard connection={overview.connection} embedded />
        </Part>
      ) : null}
      <Part title="AI titles and merging" summary={aiSummary} open={open.ai} onToggle={toggle('ai')}>
        <div className="sc-row" role="group" aria-label="AI titles and merging">
          <Button appearance={aiMode === 'ai' ? 'primary' : 'default'} isSelected={aiMode === 'ai'} isDisabled={!setup.isAdmin || saving}
            onClick={() => { void save({ aiMode: 'ai' }, 'ai'); }}>On</Button>
          <Button appearance={aiMode === 'rules' ? 'primary' : 'default'} isSelected={aiMode === 'rules'} isDisabled={!setup.isAdmin || saving}
            onClick={() => { void save({ aiMode: 'rules' }, 'ai'); }}>Rules only</Button>
        </div>
        <LimitsLine atLimit="line" />
        {setup.isAdmin ? null : <p className="sc-sub">Only a Jira admin can change this.</p>}
        {noteFor('ai')}
      </Part>
      <Part title="Jira project and issue type" summary={jiraSummary} open={open.jira} onToggle={toggle('jira')}>
        <div className="sc-field">
          <label className="sc-label" htmlFor={keyId}>Project key</label>
          <input id={keyId} className="sc-input" value={projectKey} disabled={!setup.isAdmin} placeholder="SHOP"
            onChange={(e) => setProjectKey(e.currentTarget.value)} />
        </div>
        <div className="sc-field">
          <label className="sc-label" htmlFor={typeId}>Issue type</label>
          <input id={typeId} className="sc-input" value={issueType} disabled={!setup.isAdmin} placeholder="Bug"
            onChange={(e) => setIssueType(e.currentTarget.value)} />
        </div>
        <div className="sc-row">
          <Button isDisabled={!setup.isAdmin || saving || projectKey.trim() === '' || issueType.trim() === ''}
            onClick={() => { void save({ aiMode }, 'jira'); }}>Save</Button>
        </div>
        {noteFor('jira')}
      </Part>
      <Part title="Sample data" summary={sampleSummary(sampleJob, overview.hasSampleData)} open={open.sample} onToggle={toggle('sample')}>
        <SampleData hasSampleData={overview.hasSampleData} isAdmin={setup.isAdmin} onChanged={onChanged}
          locked={sampleLocked} resume={resumeSample} progressSlot={progressSlot} onJobChange={setSampleJob} onRunningChange={(running) => {
            // Without a top slot, a Load or Remove picked up after a reload opens the row, so its progress shows.
            if (running && !progressSlot) setOpen((o) => (o.sample ? o : { ...o, sample: true }));
            onSampleRunning?.(running);
          }} />
      </Part>
    </section>
  );
}
