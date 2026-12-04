// The work item sidebar (design 1.1, expanded panel; UI Kit, render: native). Everything it says comes from
// getVerdict (src/resolvers/verdictResolver.ts); it never computes a verdict. Errors are themed here and logged.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Inline, Link, Lozenge, Stack, Text, Tooltip, useProductContext, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type { VerdictView } from '../resolverContracts';
import { FLAKY_TOOLTIP, KIND_COPY } from '../kindCopy';

const LOAD_ERROR = 'Could not load the build check. Try again in a moment.';
const HOW_WE_DECIDE = "We say 'Not your change' only when the same failure also happened on a run that cannot "
  + "include your change. Otherwise we say 'Possibly yours'. AI never makes this call.";
const NO_ISSUE_OUTAGE = 'No Jira issue: outside outage, shown as a banner.';

type Cause = NonNullable<VerdictView['causes']>[number];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** The same zero-padded 24-hour UTC time the evidence lines use. */
function hhmm(iso: string | undefined): string | null {
  const d = new Date(iso ?? '');
  return Number.isNaN(d.getTime()) ? null : `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

const bar = xcss({ backgroundColor: 'color.background.neutral', borderRadius: 'border.radius', height: '16px' });

/** Loading: placeholder lines in the final layout (headline, evidence, cause, next step, footer). */
function Skeleton() {
  return (
    <Stack space="space.150">
      {['30%', '100%', '80%', '90%', '60%'].map((w, i) => (
        <Box key={`bar-${i}`} xcss={xcss({ width: w })}>
          <Box xcss={bar} />
        </Box>
      ))}
    </Stack>
  );
}

/** The evidence line, with its first "run {id}" turned into a link to that CI run. */
function Evidence({ text, url }: { text: string; url: string | null | undefined }) {
  const m = url ? /\brun ([^\s),.]+)/.exec(text) : null;
  if (!m || !url) return <Text>{text}</Text>;
  const before = text.slice(0, m.index);
  const after = text.slice(m.index + m[0].length);
  return (
    <Text>
      {before}
      <Link href={url} openNewTab>{m[0]}</Link>
      {after}
    </Text>
  );
}

function KindChip({ label }: { label: string }) {
  const chip = <Lozenge>{label}</Lozenge>;
  return label === KIND_COPY.recurring_flaky.label ? <Tooltip content={FLAKY_TOOLTIP}>{chip}</Tooltip> : chip;
}

function CauseBlock({ cause, showEvidence }: { cause: Cause; showEvidence: boolean }) {
  return (
    <Stack space="space.050">
      <Text weight="semibold">{cause.title}</Text>
      {/* The chip sits on its own line: beside the meaning, the narrow panel cut it to "Build machi…". */}
      <Inline>
        <KindChip label={cause.kindLabel} />
      </Inline>
      <Text>{cause.kindMeaning}</Text>
      {showEvidence ? <Text>{cause.evidenceText}</Text> : null}
      {cause.jiraKey && cause.jiraUrl ? (
        <Text>
          Jira issue: <Link href={cause.jiraUrl} openNewTab>{cause.jiraKey}</Link>
        </Text>
      ) : cause.kindLabel === KIND_COPY.outside_outage.label ? (
        <Text>{NO_ISSUE_OUTAGE}</Text>
      ) : null}
    </Stack>
  );
}

function Ready({ view }: { view: VerdictView }) {
  const [open, setOpen] = useState(false);
  const causes = view.causes ?? [];
  const at = hhmm(view.checkedAt);
  return (
    <Stack space="space.200">
      <Inline>
        <Lozenge appearance={view.verdict === 'possibly_yours' ? 'moved' : 'success'} isBold>
          {view.headline}
        </Lozenge>
      </Inline>
      {view.evidenceText ? <Evidence text={view.evidenceText} url={view.evidenceRunUrl} /> : null}
      {causes.map((c, i) => <CauseBlock key={`${c.title}-${i}`} cause={c} showEvidence={causes.length > 1} />)}
      {view.nextStep ? <Text>{view.nextStep}</Text> : null}
      <Stack space="space.050">
        <Inline space="space.050" alignBlock="center">
          <Text size="small" color="color.text.subtle">
            {`Checked run ${view.checkedRunId}${at ? ` at ${at}` : ''} ·`}
          </Text>
          <Button appearance="subtle" spacing="compact" onClick={() => setOpen(!open)}>
            How we decide
          </Button>
        </Inline>
        {open ? <Text size="small">{HOW_WE_DECIDE}</Text> : null}
      </Stack>
    </Stack>
  );
}

const App = () => {
  const context = useProductContext();
  const ready = context != null;
  const issueKey = (context?.extension as { issue?: { key?: string } } | undefined)?.issue?.key ?? null;
  const [view, setView] = useState<VerdictView | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Wait for Jira's context so the panel asks once, for the work item it sits on.
    if (!ready) return;
    // The resolver reads the issue key from Jira's context; the payload copy is only a fallback.
    // invoke wraps the body in { body, metadata } only when metadata is asked for, which this panel never does.
    invoke<VerdictView>('getVerdict', issueKey ? { issueKey } : {})
      .then((v) => setView(v as VerdictView))
      .catch((e: unknown) => {
        console.error('[verdict] getVerdict failed', e);
        setFailed(true);
      });
  }, [ready, issueKey]);

  if (failed) return <Text>{LOAD_ERROR}</Text>;
  if (!view) return <Skeleton />;
  if (view.state === 'none') {
    const key = issueKey ?? 'the work item key';
    return (
      <Text>{`No builds linked to this work item yet. A build is linked when its branch name or PR title contains ${key}.`}</Text>
    );
  }
  return <Ready view={view} />;
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
