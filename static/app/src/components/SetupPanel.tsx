import { useId, useState, type ReactNode } from 'react';
import ButtonModule from '@atlaskit/button/new';
import { LimitsLine } from '@kit/ui';
import type { Overview, SetupView } from '../../../../src/resolverContracts';
import { invoke, reportError } from '../api';
import { colors, unwrapDefault } from '../theme';
import { CiSnippets } from './CiSnippets';
import { ConnectCard } from './ConnectCard';
import { SampleData } from './SampleData';

const Button = unwrapDefault(ButtonModule);

export interface SetupPanelProps { setup: SetupView; overview: Overview; onChanged: () => void }

function Part({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  const h = useId();
  return (
    <section id={id} aria-labelledby={h} className="sc-stack" style={{ gap: 8, paddingTop: 16, borderTop: `1px solid ${colors.border}` }}>
      <h3 id={h} className="sc-section-title" style={{ margin: 0 }}>{title}</h3>
      {children}
    </section>
  );
}

/** Design 1.2 Setup: (a) CI, (b) Connect, (c) AI switch, (d) Jira project and issue type, (e) sample data. */
export function SetupPanel({ setup, overview, onChanged }: SetupPanelProps) {
  const [aiMode, setAiMode] = useState(setup.aiMode);
  const [projectKey, setProjectKey] = useState(setup.projectKey ?? '');
  const [issueType, setIssueType] = useState(setup.issueTypeName ?? '');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const keyId = useId();
  const typeId = useId();

  const save = async (next: { aiMode: 'ai' | 'rules' }): Promise<void> => {
    setSaving(true);
    setNote(null);
    try {
      const v = await invoke<SetupView>('saveSettings', { projectKey, issueTypeName: issueType, aiMode: next.aiMode });
      setAiMode(v.aiMode);
      setNote({ ok: true, text: 'Saved.' });
    } catch (e) {
      reportError('saveSettings', e);
      setNote({ ok: false, text: 'Could not save. Try again.' });
    } finally {
      setSaving(false);
    }
  };

  const goToCi = (): void => document.getElementById('sc-ci')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <section className="sc-card" aria-label="Setup" data-testid="setup-panel">
      <h2 className="sc-section-title" style={{ marginBottom: 0 }}>Setup</h2>
      <div className="sc-stack" style={{ gap: 16 }}>
        <Part title="Add to your CI" id="sc-ci"><CiSnippets setup={setup} /></Part>
        {overview.connection.connected ? <Part title="Search in Rovo"><ConnectCard connection={overview.connection} embedded /></Part> : null}
        <Part title="AI titles and merging">
          <div className="sc-row" role="group" aria-label="AI titles and merging">
            <Button appearance={aiMode === 'ai' ? 'primary' : 'default'} isSelected={aiMode === 'ai'} isDisabled={!setup.isAdmin || saving}
              onClick={() => { void save({ aiMode: 'ai' }); }}>On</Button>
            <Button appearance={aiMode === 'rules' ? 'primary' : 'default'} isSelected={aiMode === 'rules'} isDisabled={!setup.isAdmin || saving}
              onClick={() => { void save({ aiMode: 'rules' }); }}>Rules only</Button>
          </div>
          <LimitsLine />
          {setup.isAdmin ? null : <p className="sc-sub">Only a Jira admin can change this.</p>}
        </Part>
        <Part title="Jira project and issue type">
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
              onClick={() => { void save({ aiMode }); }}>Save</Button>
          </div>
          {note ? <p className={note.ok ? 'sc-note' : 'sc-note warn'} role="status">{note.text}</p> : null}
        </Part>
        <Part title="Sample data">
          <SampleData hasSampleData={overview.hasSampleData} isAdmin={setup.isAdmin} onChanged={onChanged} onGoToCi={goToCi} />
        </Part>
      </div>
    </section>
  );
}
