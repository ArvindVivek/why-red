// rules_hash (design 4.6): one fingerprint of everything that decides an eval score. It hashes exported data, not
// file bytes, so reformatting never changes it, while a changed pattern, constant, prompt or copy template does.
// The copy templates live inside functions, so they are captured by rendering each one on fixed probe inputs.
// Brand text stays out on purpose: a product rename after the Dec 6 freeze must not void the Week B score.
import { createHash } from 'node:crypto';
import type { Cause, CauseKind, FailureRecord, RunRecord } from '../contracts';
import * as prompts from '../ai/prompts';
import { RULES_ONLY_REASON, RULES_TITLE_ERROR_MAX, rulesTitle } from '../ai/rulesOnlyCauseAi';
import * as constants from './constants';
import { EMPTY_LOG_ERROR_LINE, extractFailures } from './extract';
import { kindFor } from './kinds';
import { nextStepFor, nextStepWithoutCause } from './nextStep';
import { normalize } from './normalize';
import { PATTERNS } from './patterns';
import { REDACTED, REDACTION_RULES } from './redact';
import { verdictFor } from './verdict';

/** 16 hex characters (64 bits), the same length as a signature hash: plenty to tell rule sets apart. */
export const RULES_HASH_HEX_LEN = 16;

/** JSON with object keys sorted at every level, so key order in source never changes the hash. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)));
  });
}

const KINDS: readonly CauseKind[] = ['code_regression', 'environment_change', 'recurring_flaky', 'outside_outage',
  'unsure'];
const PROBE_SHA = 'abcdef1234567890abcdef1234567890abcdef12';
const PROBE_FIX = '1234567abcdef1234567abcdef1234567abcdef1';
const PROBE_LINE = 'probe: command not found';

function probeCause(kind: CauseKind, over: Partial<Cause> = {}): Cause {
  return {
    id: 'c-probe', kind, kindEvidence: '', title: '', titleSource: 'rules', state: 'open', jiraKey: 'PROBE-1',
    firstSeenAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', firstBadSha: PROBE_SHA,
    fixedSha: null, signatureHashes: ['p'], joins: [], failureCount: 1, repoCount: 1, dayCount: 1,
    lastCommentEventAt: null, version: 1, simulated: false, ...over,
  };
}

function probeRun(runId: string, over: Partial<RunRecord>): RunRecord {
  return {
    id: runId, idemKey: runId, workItemKey: null, source: 'weekA', receivedAt: '2026-01-01T00:00:00.000Z',
    ci: 'seed', repo: 'probe-repo', branch: 'main', defaultBranch: 'main', sha: PROBE_FIX, branchShas: [],
    job: 'build', attempt: 1, runId, runUrl: `https://ci.example/${runId}`, runnerImage: 'image-a',
    status: 'failed', startedAt: '2026-01-01T09:00:00.000Z', ...over,
  };
}

/** Every copy template the engine renders, on fixed inputs (design 4.4 and 4.5 strings). */
function templateProbes(): Record<string, string> {
  const ctx = { sha7: 'abcdef1', errorLine: PROBE_LINE, passedSameSha: false };
  const out: Record<string, string> = {
    emptyLog: EMPTY_LOG_ERROR_LINE, redacted: REDACTED, rulesOnlyReason: RULES_ONLY_REASON,
    rulesTitleMax: String(RULES_TITLE_ERROR_MAX), rulesTitle: rulesTitle({ errorLine: PROBE_LINE, repoCount: 2 }),
    possiblyYours: nextStepWithoutCause({ verdict: 'possibly_yours' }, ctx),
    possiblyYoursPassed: nextStepWithoutCause({ verdict: 'possibly_yours' }, { ...ctx, passedSameSha: true }),
    notYoursNoCause: nextStepWithoutCause({ verdict: 'not_yours' }, ctx),
    fixed: nextStepFor({ verdict: 'not_yours' }, probeCause('code_regression', { fixedSha: PROBE_FIX }), ctx),
  };
  for (const kind of KINDS) out[`next:${kind}`] = nextStepFor({ verdict: 'not_yours' }, probeCause(kind), ctx);

  // A runner change on main, then a branch run with the same failure after its PR opened: kind and verdict text.
  const pass = probeRun('p1', { status: 'passed', startedAt: '2026-01-01T08:00:00.000Z' });
  const main = probeRun('f1', { runnerImage: 'image-b' });
  const branch = probeRun('f2', {
    branch: 'feature/PRB-1', workItemKey: 'PRB-1', sha: PROBE_SHA, branchShas: [PROBE_SHA], prNumber: 7,
    prTarget: 'main', prOpenedAt: '2026-01-01T09:30:00.000Z', startedAt: '2026-01-01T10:00:00.000Z',
  });
  const failure = (runId: string): FailureRecord => ({
    id: `${runId}#0`, runId, testName: null, errorLine: PROBE_LINE, patternClass: 'missing_tool', frames: [],
    excerpt: PROBE_LINE, signatureHash: 'p',
  });
  const runs = [pass, main, branch];
  const fails = [failure('f1'), failure('f2')];
  const kind = kindFor(probeCause('unsure'), runs, fails);
  const cause = probeCause(kind.kind, { kindEvidence: kind.evidence });
  const byRun = new Map(fails.map((f) => [f.runId, [f]]));
  const verdict = verdictFor(branch, runs, byRun, new Map([['p', cause]]));
  const lonely = verdictFor(branch, [branch], byRun, new Map([['p', cause]]));
  out.kindEvidence = kind.evidence;
  out.verdictEvidence = verdict.evidenceText;
  out.verdictNext = verdict.nextStep;
  out.possiblyEvidence = lonely.evidenceText;

  // The normalize rules and the log runners are private to their files, so their output on fixed logs stands in.
  out.normalize = normalize('2026-11-20T10:00:01.1234567Z /home/runner/work/_temp/3f2a9c1e-5b7d-4e8a-9c0f-'
    + '1a2b3c4d5e6f.sh: connect ECONNRESET 10.0.0.4:443 after 0.21s at 0x7f3a2b1c4d90 on 9f3e1c2abcdef');
  out.extract = JSON.stringify(PROBE_LOGS.map((logTail) => extractFailures({ ...pass, status: 'failed', logTail })));
  return out;
}

const PROBE_LOGS = [
  '2026-11-20T10:00:01.1234567Z /home/runner/work/_temp/x.sh: line 1: tsc: command not found\n'
    + 'Error: Process completed with exit code 127.',
  'docker: Error response from daemon: toomanyrequests: You have reached your pull rate limit.',
  'FAILED tests/test_cart.py::test_total - AssertionError: assert 4 == 5\n=== 1 failed in 0.12s ===',
  'npm ERR! code ETIMEDOUT\nnpm ERR! network request to https://registry.npmjs.org/react failed',
  '',
];

/** Everything rules_hash covers, as plain data. */
export function rulesInput(): Record<string, unknown> {
  return {
    patterns: PATTERNS, redaction: REDACTION_RULES, constants: { ...constants }, prompts: { ...prompts },
    templates: templateProbes(),
  };
}

/** The fingerprint of a given input, so a test can show that changing any part changes the hash. */
export function rulesHashOf(input: unknown): string {
  return createHash('sha256').update(canonicalJson(input), 'utf8').digest('hex').slice(0, RULES_HASH_HEX_LEN);
}

let cached: string | null = null;

export function rulesHash(): string {
  cached ??= rulesHashOf(rulesInput());
  return cached;
}
