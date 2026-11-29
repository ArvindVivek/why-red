import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  CodeBlock,
  Heading,
  Inline,
  Label,
  Lozenge,
  RadioGroup,
  SectionMessage,
  Stack,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { SWITCH_OPTIONS, DEFAULT_SWITCHES, type Switches } from '../switches';

interface DocRow {
  docId: string;
  title: string;
  word: string;
  issueKey: string;
  writtenAt: string;
  accepted: boolean | null;
}

interface Status {
  connection: { connectionId: string; name: string; receivedAt: string } | null;
  connectionEvents: { action: string; receivedAt: string }[];
  switches: Switches;
  docs: Record<string, DocRow>;
  log: { at: string; label: string; value: string }[];
}

const SWITCH_LABELS: Record<keyof Switches, string> = {
  principal: 'Principal type',
  associations: 'associations.set as',
  category: 'Document category',
  deleteFn: 'Delete with',
  graphQuery: 'Graph read query (design 6.7)',
};

const App = () => {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);
  const [issueKey, setIssueKey] = useState('');
  const [word, setWord] = useState('');
  const [docId, setDocId] = useState('sc1-doc-1');
  const [customQuery, setCustomQuery] = useState('');
  const [customVariables, setCustomVariables] = useState('');
  const [customOperationName, setCustomOperationName] = useState('');

  // invoke wraps the body in { body, metadata } only when metadata is requested, which this page never does.
  const refresh = async () => setStatus((await invoke('status')) as Status);
  useEffect(() => {
    refresh().catch((e) => console.error('[sc1] status failed', e));
  }, []);

  const run = async (name: string, payload?: Record<string, unknown>) => {
    setBusy(name);
    const started = Date.now();
    try {
      const out = await invoke(name, payload);
      setResult({ call: name, ms: Date.now() - started, out });
    } catch (e) {
      console.error(`[sc1] ${name} failed`, e);
      setResult({ call: name, ms: Date.now() - started, error: String(e) });
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  if (!status) return <Text>Loading…</Text>;
  const switches = status.switches ?? DEFAULT_SWITCHES;

  return (
    <Stack space="space.200">
      <Heading size="medium">SC1 graph spike</Heading>
      {status.connection ? (
        <SectionMessage appearance="success" title="Connected">
          <Text>
            Connection {status.connection.name} ({status.connection.connectionId}). onConnectionChange arrived at{' '}
            {status.connection.receivedAt}.
          </Text>
        </SectionMessage>
      ) : (
        <SectionMessage appearance="warning" title="Not connected yet">
          <Text>
            Do the admin Connect click: Atlassian Administration, Apps, Site, Connected apps, Same Cause SC1,
            Connections, Connect. Then press Refresh.
          </Text>
        </SectionMessage>
      )}

      <Heading size="small">Switches</Heading>
      {(Object.keys(SWITCH_OPTIONS) as (keyof Switches)[]).map((name) => (
        <Stack key={name} space="space.050">
          <Label labelFor={`sw-${name}`}>{SWITCH_LABELS[name]}</Label>
          <RadioGroup
            name={`sw-${name}`}
            value={switches[name]}
            options={SWITCH_OPTIONS[name].map((v) => ({ name: `sw-${name}`, value: v, label: v }))}
            onChange={(e) => run('saveSwitches', { ...switches, [name]: e.target.value })}
          />
        </Stack>
      ))}

      <Heading size="small">Document</Heading>
      <Label labelFor="issue">Jira work item key (it must exist)</Label>
      <Textfield id="issue" value={issueKey} placeholder="SHOP-1" onChange={(e) => setIssueKey(e.target.value)} />
      <Label labelFor="word">Unique word (leave empty to make one)</Label>
      <Textfield id="word" value={word} onChange={(e) => setWord(e.target.value)} />
      <Label labelFor="doc">Document id (change it to write a second, separate Document)</Label>
      <Textfield id="doc" value={docId} onChange={(e) => setDocId(e.target.value)} />
      <Inline space="space.100">
        <Button
          appearance="primary"
          isDisabled={!!busy || !issueKey}
          onClick={() => run('write', { issueKey, word, docId })}
        >
          Write Document
        </Button>
        <Button isDisabled={!!busy} onClick={() => run('indexStatus', { docId })}>
          Check index status
        </Button>
        <Button appearance="warning" isDisabled={!!busy} onClick={() => run('delete', { docId })}>
          Delete ({switches.deleteFn})
        </Button>
        <Button isDisabled={!!busy} onClick={() => refresh()}>
          Refresh
        </Button>
      </Inline>
      {Object.values(status.docs).map((d) => (
        <Inline key={d.docId} space="space.100" alignBlock="center">
          <Lozenge appearance={d.accepted ? 'success' : d.accepted === false ? 'removed' : 'default'}>
            {d.accepted ? 'accepted' : d.accepted === false ? 'rejected' : 'unknown'}
          </Lozenge>
          <Text>
            {d.docId}: "{d.title}", word {d.word}, linked to {d.issueKey}, written {d.writtenAt}
          </Text>
        </Inline>
      ))}

      <Heading size="small">Graph read as the user (one-hour time box)</Heading>
      <Text>Uses the work item key above. Mode: {switches.graphQuery}.</Text>
      {switches.graphQuery === 'custom' ? (
        <Stack space="space.100">
          <Label labelFor="cq">Query</Label>
          <TextArea id="cq" value={customQuery} isMonospaced onChange={(e) => setCustomQuery(e.target.value)} />
          <Label labelFor="cv">Variables as JSON (empty means {'{ "id": <issue ARI> }'})</Label>
          <Textfield id="cv" value={customVariables} onChange={(e) => setCustomVariables(e.target.value)} />
          <Label labelFor="co">Operation name (company_operation)</Label>
          <Textfield id="co" value={customOperationName} onChange={(e) => setCustomOperationName(e.target.value)} />
        </Stack>
      ) : null}
      <Button
        isDisabled={!!busy || !issueKey}
        onClick={() => run('graphRead', { issueKey, customQuery, customVariables, customOperationName })}
      >
        Run graph read
      </Button>

      <Heading size="small">Last result</Heading>
      <Text>{busy ? `Running ${busy}…` : ''}</Text>
      <CodeBlock language="json" text={JSON.stringify(result, null, 2) ?? 'null'} />

      <Heading size="small">Log (newest first)</Heading>
      <Button isDisabled={!!busy} onClick={() => run('clearLog')}>
        Clear log
      </Button>
      <CodeBlock
        language="text"
        text={status.log.map((l) => `${l.at} ${l.label}\n${l.value}`).join('\n\n') || 'empty'}
      />
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
