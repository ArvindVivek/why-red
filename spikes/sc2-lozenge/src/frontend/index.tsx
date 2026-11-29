import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, CodeBlock, Inline, Lozenge, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { STATES, type FetchLog, type IssueState, type StateName } from '../states';

interface View {
  ok: boolean;
  reason?: string;
  key?: string;
  now?: string;
  state?: IssueState | null;
  fetches?: FetchLog | null;
}

const App = () => {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);

  // invoke wraps the body in { body, metadata } only when metadata is requested, which this panel never does.
  const load = async () => setView((await invoke('get')) as View);
  useEffect(() => {
    load().catch((e) => console.error('[sc2] load failed', e));
  }, []);

  const set = async (state: StateName) => {
    setBusy(true);
    try {
      await invoke('set', { state });
    } catch (e) {
      console.error('[sc2] set failed', e);
    } finally {
      setBusy(false);
      await load();
    }
  };

  if (!view) return <Text>Loading…</Text>;
  if (!view.ok) return <Text>{view.reason ?? 'Could not load.'}</Text>;
  const current = view.state ? STATES[view.state.state] : null;

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Text>Now:</Text>
        {current ? <Lozenge appearance={current.type}>{current.label}</Lozenge> : <Text>no lozenge (no builds)</Text>}
      </Inline>
      <Text>
        {view.key}: changed {view.state?.changedAt ?? 'never'} via {view.state?.via ?? '-'}. Panel loaded {view.now}.
      </Text>
      <Text>
        Custom field write: {view.state?.field ? `${view.state.field.method} HTTP ${view.state.field.status}` : '-'}
      </Text>
      <Inline space="space.100">
        {(Object.keys(STATES) as StateName[]).map((s) => (
          <Button key={s} isDisabled={busy} onClick={() => set(s)}>
            {s}
          </Button>
        ))}
        <Button isDisabled={busy} onClick={() => load()}>
          Refresh
        </Button>
      </Inline>
      <Text>dynamicProperties calls for this issue: {view.fetches?.count ?? 0}</Text>
      <CodeBlock
        language="text"
        text={
          (view.fetches?.history ?? [])
            .map((f) => `${f.at}  ${f.state}  ${f.msSinceChange === null ? '-' : `${f.msSinceChange} ms after change`}`)
            .join('\n') || 'no calls yet'
        }
      />
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
