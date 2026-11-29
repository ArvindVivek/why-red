import { useId, useState } from 'react';
import ButtonModule from '@atlaskit/button/new';
import CopyIconModule from '@atlaskit/icon/core/copy';
import EyeIconModule from '@atlaskit/icon/core/eye-open';
import EyeOffIconModule from '@atlaskit/icon/core/eye-open-strikethrough';
import type { SetupView } from '../../../../src/resolverContracts';
import { invoke, reportError } from '../api';
import { unwrapDefault } from '../theme';

const Button = unwrapDefault(ButtonModule);
const CopyIcon = unwrapDefault(CopyIconModule);
const EyeIcon = unwrapDefault(EyeIconModule);
const EyeOffIcon = unwrapDefault(EyeOffIconModule);

// The report step only, from ci/github-actions.yml and ci/bitbucket-pipelines.yml. The full files, with the build
// step and the comments, ship in the repo's ci folder next to same-cause-post.sh.
const GITHUB = `- name: Report build result
  if: always()
  shell: bash
  env:
    SAME_CAUSE_URL: \${{ secrets.SAME_CAUSE_URL }}
    SAME_CAUSE_SECRET: \${{ secrets.SAME_CAUSE_SECRET }}
    SAME_CAUSE_STATUS: \${{ job.status }}
    SAME_CAUSE_LOG: build.log
    SAME_CAUSE_SHA: \${{ github.event.pull_request.head.sha || github.sha }}
    SAME_CAUSE_DEFAULT_BRANCH: \${{ github.event.repository.default_branch }}
    SAME_CAUSE_PR_OPENED_AT: \${{ github.event.pull_request.created_at }}
  run: bash ci/same-cause-post.sh`;

const BITBUCKET = `after-script:
  - export SAME_CAUSE_LOG=build.log
  - export SAME_CAUSE_RUNNER_IMAGE=node:22
  - export SAME_CAUSE_DEFAULT_BRANCH=main
  - export SAME_CAUSE_JOB=build
  - bash ci/same-cause-post.sh`;

const TABS = [
  { id: 'github', label: 'GitHub Actions', text: GITHUB },
  { id: 'bitbucket', label: 'Bitbucket Pipelines', text: BITBUCKET },
] as const;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    reportError('clipboard', e);
    return false;
  }
}

export function CiSnippets({ setup }: { setup: SetupView }) {
  const id = useId();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('github');
  const [copied, setCopied] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const current = TABS.find((t) => t.id === tab) ?? TABS[0];

  const copy = async (key: string, text: string): Promise<void> => {
    if (await copyText(text)) {
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
    } else {
      setNote({ ok: false, text: 'Could not copy. Select the text and copy it yourself.' });
    }
  };

  const reveal = async (): Promise<void> => {
    if (secret) { setSecret(null); return; }
    try {
      setSecret((await invoke<{ secret: string }>('revealSecret')).secret);
    } catch (e) {
      reportError('revealSecret', e);
      setNote({ ok: false, text: 'Could not show the secret. Try again.' });
    }
  };

  const sendTest = async (): Promise<void> => {
    setBusy(true);
    try {
      const r = await invoke<{ ok: boolean; message: string }>('sendTestPost');
      setNote({ ok: r.ok, text: r.message });
    } catch (e) {
      reportError('sendTestPost', e);
      setNote({ ok: false, text: 'The test post did not go through. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sc-stack" style={{ gap: 12 }} data-testid="ci-snippets">
      <p className="sc-sub">Add one step to your CI. It sends the failed log after each build and never turns a build red.</p>
      <div>
        <div className="sc-tabs" role="tablist" aria-label="CI system">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" id={`${id}-${t.id}`} className="sc-tab" aria-selected={tab === t.id}
              aria-controls={`${id}-panel`} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${current.id}`} className="sc-stack">
          <pre className="sc-pre" tabIndex={0}>{current.text}</pre>
          <div className="sc-row">
            <Button iconBefore={() => <CopyIcon label="" />} onClick={() => { void copy('snippet', current.text); }}>
              {copied === 'snippet' ? 'Copied' : 'Copy snippet'}
            </Button>
          </div>
        </div>
      </div>
      {setup.isAdmin ? (
        <div className="sc-stack" style={{ gap: 12 }}>
          <div className="sc-field">
            <span className="sc-label">Address to post to</span>
            <pre className="sc-pre" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} tabIndex={0}>{setup.webtriggerUrl}</pre>
            <div className="sc-row">
              <Button iconBefore={() => <CopyIcon label="" />} onClick={() => { void copy('url', setup.webtriggerUrl); }}>
                {copied === 'url' ? 'Copied' : 'Copy address'}
              </Button>
            </div>
          </div>
          <div className="sc-field">
            <span className="sc-label">Secret</span>
            <pre className="sc-pre" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} data-testid="secret-value">{secret ?? setup.secretMasked}</pre>
            <div className="sc-row">
              <Button iconBefore={() => (secret ? <EyeOffIcon label="" /> : <EyeIcon label="" />)} onClick={() => { void reveal(); }}>
                {secret ? 'Hide secret' : 'Show secret'}
              </Button>
              {secret ? (
                <Button iconBefore={() => <CopyIcon label="" />} onClick={() => { void copy('secret', secret); }}>
                  {copied === 'secret' ? 'Copied' : 'Copy secret'}
                </Button>
              ) : null}
            </div>
          </div>
          <div className="sc-row">
            <Button isDisabled={busy} onClick={() => { void sendTest(); }}>{busy ? 'Sending' : 'Send a test post'}</Button>
          </div>
        </div>
      ) : (
        <div className="sc-stack" style={{ gap: 4 }}>
          <p className="sc-p" data-testid="secret-status">Secret: {setup.hasSecret ? 'Set' : 'Not set'}</p>
          <p className="sc-note">Only a Jira admin can see the address and secret. Ask an admin to add this step.</p>
        </div>
      )}
      {note ? <p className={note.ok ? 'sc-note' : 'sc-note warn'} role="status">{note.text}</p> : null}
    </div>
  );
}
