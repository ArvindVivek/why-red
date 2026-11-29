// Payload validation for the ingest web trigger (design 9, "Validation"). Every field has a type and a length cap,
// unknown fields are dropped (never stored), and times are normalized to UTC ISO strings. The first problem found
// is returned as one plain sentence for the CI log.
import type { Ci, IngestPayload } from '../contracts';
import { LOG_TAIL_MAX_BYTES, MAX_BRANCH_SHAS } from '../engine';

/** Design 9: repo and branch names up to 200 characters. */
export const NAME_MAX = 200;
/**
 * The idempotency key is `ci:repo:runId:job:attempt` and must fit sc_run.idem_key (VARCHAR(400)). With repo at
 * 200, a 100-character run id and an 80-character job name keep it at 394 at most. Real CI ids and job names are
 * far shorter (GitHub run ids are 11 digits).
 */
export const RUN_ID_MAX = 100;
export const JOB_MAX = 80;
export const URL_MAX = 1000;
/** No CI retries a job more than a handful of times; the cap only keeps the key short. */
export const ATTEMPT_MAX = 1000;
const SHA = /^[0-9a-f]{7,40}$/;
const CIS: readonly Ci[] = ['github', 'bitbucket', 'seed', 'other'];

export type Validation = { ok: true; payload: IngestPayload } | { ok: false; error: string };

class Invalid extends Error {}

function fail(message: string): never {
  throw new Invalid(message);
}

type Obj = Record<string, unknown>;

function text(o: Obj, key: string, max: number): string {
  const v = o[key];
  if (typeof v !== 'string' || v.trim() === '') fail(`Field ${key} is missing. It must be text.`);
  if (v.length > max) fail(`Field ${key} is too long. Use at most ${max} characters.`);
  return v;
}

function optionalText(o: Obj, key: string, max: number): string | null {
  return o[key] === undefined || o[key] === null ? null : text(o, key, max);
}

function time(o: Obj, key: string, required: boolean): string | null {
  const v = o[key];
  if (v === undefined || v === null) {
    if (required) fail(`Field ${key} is missing. It must be a time like 2026-12-08T09:30:00Z.`);
    return null;
  }
  const ms = typeof v === 'string' ? Date.parse(v) : NaN;
  if (Number.isNaN(ms)) fail(`Field ${key} must be a time like 2026-12-08T09:30:00Z.`);
  return new Date(ms).toISOString();
}

function sha(v: unknown, key: string): string {
  if (typeof v !== 'string' || !SHA.test(v)) fail(`Field ${key} must be a commit id: 7 to 40 lowercase hex characters.`);
  return v;
}

function log(o: Obj, key: string): string | undefined {
  const v = o[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') fail(`Field ${key} must be text.`);
  if (Buffer.byteLength(v, 'utf8') > LOG_TAIL_MAX_BYTES) fail(`Field ${key} is too big. Send at most 64 KB.`);
  return v;
}

function check(body: unknown, opts: { allowSimulated: boolean }): IngestPayload {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) fail('The body must be one JSON object.');
  const o = body as Obj;
  if (!CIS.includes(o.ci as Ci)) fail(`Field ci must be one of: ${CIS.join(', ')}.`);
  const repo = text(o, 'repo', NAME_MAX);
  const branch = text(o, 'branch', NAME_MAX);
  const defaultBranch = text(o, 'defaultBranch', NAME_MAX);
  const commit = sha(o.sha, 'sha');
  let branchShas: string[] = [];
  if (o.branchShas !== undefined && o.branchShas !== null) {
    if (!Array.isArray(o.branchShas)) fail('Field branchShas must be a list of commit ids.');
    if (o.branchShas.length > MAX_BRANCH_SHAS) fail(`Field branchShas has too many commits. Send at most ${MAX_BRANCH_SHAS}.`);
    branchShas = o.branchShas.map((s) => sha(s, 'branchShas'));
  }
  let prNumber: number | null = null;
  if (o.prNumber !== undefined && o.prNumber !== null) {
    if (!Number.isSafeInteger(o.prNumber) || (o.prNumber as number) < 1) fail('Field prNumber must be a whole number above 0.');
    prNumber = o.prNumber as number;
  }
  let prState: IngestPayload['prState'] = null;
  if (o.prState !== undefined && o.prState !== null) {
    if (o.prState !== 'open' && o.prState !== 'closed' && o.prState !== 'merged') fail('Field prState must be open, closed or merged.');
    prState = o.prState;
  }
  if (!Number.isSafeInteger(o.attempt) || (o.attempt as number) < 1 || (o.attempt as number) > ATTEMPT_MAX) {
    fail(`Field attempt must be a whole number from 1 to ${ATTEMPT_MAX}.`);
  }
  const runUrl = text(o, 'runUrl', URL_MAX);
  if (!/^https?:\/\//.test(runUrl)) fail('Field runUrl must be a web address starting with https://.');
  if (o.status !== 'failed' && o.status !== 'passed') fail('Field status must be failed or passed.');
  if (o.simulated !== undefined && typeof o.simulated !== 'boolean') fail('Field simulated must be true or false.');

  // Built field by field, so nothing the sender added beyond the contract is kept.
  const payload: IngestPayload = {
    ci: o.ci as Ci, repo, branch, defaultBranch, sha: commit, branchShas,
    prNumber, prTarget: optionalText(o, 'prTarget', NAME_MAX), prState, prOpenedAt: time(o, 'prOpenedAt', false),
    job: text(o, 'job', JOB_MAX), attempt: o.attempt as number, runId: text(o, 'runId', RUN_ID_MAX), runUrl,
    runnerImage: optionalText(o, 'runnerImage', NAME_MAX), status: o.status,
    startedAt: time(o, 'startedAt', true) as string,
  };
  const logTail = log(o, 'logTail');
  const junitXml = log(o, 'junitXml');
  if (logTail !== undefined) payload.logTail = logTail;
  if (junitXml !== undefined) payload.junitXml = junitXml;
  // Only the bundled sample marks runs as simulated; a live CI post never can.
  if (opts.allowSimulated && o.simulated === true) payload.simulated = true;
  return payload;
}

export function validatePayload(body: unknown, opts: { allowSimulated?: boolean } = {}): Validation {
  try {
    return { ok: true, payload: check(body, { allowSimulated: opts.allowSimulated === true }) };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    throw e;
  }
}
