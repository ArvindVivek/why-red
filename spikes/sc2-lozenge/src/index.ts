import Resolver from '@forge/resolver';
import type { WebTriggerRequest, WebTriggerResponse } from '@forge/api';
import { getFetchLog, getState, recordFetch, resetIssue, setState } from './state';
import { isStateName, STATES } from './states';

type Loose = Record<string, unknown> | undefined;

/** The issue key from whatever shape Jira sends; the log line shows which path held it. */
function issueKeyFrom(payload: unknown): { key: string | null; path: string } {
  const p = payload as Loose;
  const ext = (p?.extension ?? (p?.context as Loose)?.extension) as Loose;
  const candidates: [string, unknown][] = [
    ['extension.issue.key', (ext?.issue as Loose)?.key],
    ['issueKey', p?.issueKey],
    ['issue.key', (p?.issue as Loose)?.key],
    ['context.issueKey', (p?.context as Loose)?.issueKey],
  ];
  for (const [path, value] of candidates) if (typeof value === 'string' && value) return { key: value, path };
  return { key: null, path: 'none' };
}

function keysOf(v: unknown, depth = 0): unknown {
  if (!v || typeof v !== 'object' || depth > 3) return typeof v;
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, c]) => [k, keysOf(c, depth + 1)]));
}

// jira:issueContext dynamicProperties. Jira calls this on first render (the first expand, per the module page)
// and again on each collapse. Every call is logged with its lag since the last data change.
export async function dynamicProperties(payload: unknown) {
  const { key, path } = issueKeyFrom(payload);
  // VERIFY in SC2: the payload shape; this line is the evidence.
  console.log('[sc2] dynamicProperties payload shape', JSON.stringify(keysOf(payload)), 'issue key from', path);
  if (!key) return { label: 'Build check' };
  const state = await getState(key);
  const log = await recordFetch(key, state);
  console.log('[sc2] dynamicProperties fetch', JSON.stringify({ key, count: log.count, entry: log.history[0] }));
  const lozenge = state ? STATES[state.state] : null;
  // VERIFY in SC2: the return shape { label, status: { type: 'lozenge', value: { label, type } } }, and whether
  // leaving status out (the "no builds" state) clears a lozenge shown before.
  if (!lozenge) return { label: 'Build check' };
  return { label: 'Build check', status: { type: 'lozenge', value: { label: lozenge.label, type: lozenge.type } } };
}

// The expanded panel: shows the state and the fetch log, and flips the state from inside the issue.
const resolver = new Resolver();
resolver.define('get', async ({ context }) => {
  const key = issueKeyFrom(context).key;
  if (!key) return { ok: false, reason: 'No issue key in the context.' };
  const state = (await getState(key)) ?? null;
  return { ok: true, key, now: new Date().toISOString(), state, fetches: await getFetchLog(key) };
});
resolver.define('set', async ({ payload, context }) => {
  const key = issueKeyFrom(context).key;
  if (!key || !isStateName(payload?.state)) return { ok: false, reason: 'Bad issue or state.' };
  return { ok: true, key, state: await setState(key, payload.state, 'panel') };
});
export const panelResolver = resolver.getDefinitions();

function json(statusCode: number, body: unknown): WebTriggerResponse {
  return { statusCode, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(body, null, 2) };
}

// The web trigger flips the data without touching the issue view, which is how the update timing is measured.
// ?op=set&issue=KEY&state=not-yours|possibly|passing|none   ?op=get&issue=KEY   ?op=reset&issue=KEY
export async function flip(req: WebTriggerRequest): Promise<WebTriggerResponse> {
  const q = req.queryParameters ?? {};
  const op = q.op?.[0];
  const issue = q.issue?.[0]?.trim().toUpperCase();
  if (!issue) return json(400, { ok: false, reason: 'Add &issue=KEY-1' });
  try {
    if (op === 'set') {
      const state = q.state?.[0];
      if (!isStateName(state)) return json(400, { ok: false, reason: `state must be one of ${Object.keys(STATES)}` });
      return json(200, { ok: true, issue, state: await setState(issue, state, 'webtrigger') });
    }
    if (op === 'get') {
      const body = { ok: true, issue, now: new Date().toISOString(), state: (await getState(issue)) ?? null };
      return json(200, { ...body, fetches: await getFetchLog(issue) });
    }
    if (op === 'reset') {
      await resetIssue(issue);
      return json(200, { ok: true, issue, reset: true });
    }
    return json(400, { ok: false, reason: 'Use ?op=set, get or reset' });
  } catch (e) {
    console.error('[sc2] flip failed', e);
    return json(500, { ok: false, reason: e instanceof Error ? e.message : String(e) });
  }
}
