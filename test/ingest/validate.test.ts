import { describe, expect, it } from 'vitest';
import { JOB_MAX, NAME_MAX, RUN_ID_MAX, validatePayload } from '../../src/ingest/validate';
import { idemKeyOf } from '../../src/engine';
import { livePayload } from './payloads';

const bad = (over: Record<string, unknown>): string => {
  const v = validatePayload({ ...livePayload(), ...over });
  if (v.ok) throw new Error('expected a validation error');
  return v.error;
};

describe('validatePayload', () => {
  it('accepts a full payload and keeps every contract field', () => {
    const v = validatePayload(livePayload());
    expect(v.ok && v.payload).toEqual(livePayload());
  });

  it('drops unknown fields, so nothing beyond the contract is stored', () => {
    const v = validatePayload({ ...livePayload(), author: 'Dana', email: 'dana@example.com', extra: { a: 1 } });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(Object.keys(v.payload)).not.toContain('author');
    expect(Object.keys(v.payload)).not.toContain('email');
    expect(Object.keys(v.payload)).not.toContain('extra');
  });

  it('drops simulated from a live post but keeps it for the bundled sample', () => {
    const v = validatePayload({ ...livePayload(), simulated: true });
    expect(v.ok && v.payload.simulated).toBeUndefined();
    const s = validatePayload({ ...livePayload(), simulated: true }, { allowSimulated: true });
    expect(s.ok && s.payload.simulated).toBe(true);
  });

  it('normalizes times to UTC ISO strings', () => {
    const v = validatePayload({ ...livePayload(), startedAt: '2026-12-08T11:30:00+02:00' });
    expect(v.ok && v.payload.startedAt).toBe('2026-12-08T09:30:00.000Z');
  });

  it('checks the commit id shape', () => {
    expect(bad({ sha: 'ABCDEF1' })).toBe('Field sha must be a commit id: 7 to 40 lowercase hex characters.');
    expect(bad({ sha: 'abc12' })).toContain('Field sha');
    expect(bad({ sha: 'a'.repeat(41) })).toContain('Field sha');
    expect(bad({ branchShas: ['nothex!'] })).toContain('Field branchShas');
  });

  it('caps lengths and list sizes', () => {
    expect(bad({ repo: 'r'.repeat(NAME_MAX + 1) })).toBe(`Field repo is too long. Use at most ${NAME_MAX} characters.`);
    expect(bad({ branch: 'b'.repeat(NAME_MAX + 1) })).toContain('Field branch');
    expect(bad({ branchShas: Array.from({ length: 51 }, () => 'abcdef1') })).toBe('Field branchShas has too many commits. Send at most 50.');
    expect(bad({ logTail: 'x'.repeat(64 * 1024 + 1) })).toBe('Field logTail is too big. Send at most 64 KB.');
    expect(bad({ junitXml: 'x'.repeat(64 * 1024 + 1) })).toBe('Field junitXml is too big. Send at most 64 KB.');
    expect(validatePayload({ ...livePayload(), logTail: 'x'.repeat(64 * 1024) }).ok).toBe(true);
  });

  it('keeps the longest allowed idempotency key inside the sc_run column', () => {
    const v = validatePayload({
      ...livePayload(), ci: 'bitbucket', repo: 'r'.repeat(NAME_MAX), runId: 'n'.repeat(RUN_ID_MAX), job: 'j'.repeat(JOB_MAX), attempt: 1000,
    });
    expect(v.ok).toBe(true);
    if (v.ok) expect(`weekA:${idemKeyOf(v.payload)}`.length).toBeLessThanOrEqual(420);
    if (v.ok) expect(idemKeyOf(v.payload).length).toBeLessThanOrEqual(400);
  });

  it('rejects wrong types and missing fields with one plain sentence', () => {
    expect(bad({ ci: 'jenkins' })).toBe('Field ci must be one of: github, bitbucket, seed, other.');
    expect(bad({ repo: undefined })).toBe('Field repo is missing. It must be text.');
    expect(bad({ status: 'red' })).toBe('Field status must be failed or passed.');
    expect(bad({ attempt: 0 })).toContain('Field attempt');
    expect(bad({ attempt: 1.5 })).toContain('Field attempt');
    expect(bad({ startedAt: 'yesterday' })).toBe('Field startedAt must be a time like 2026-12-08T09:30:00Z.');
    expect(bad({ runUrl: 'javascript:alert(1)' })).toBe('Field runUrl must be a web address starting with https://.');
    expect(bad({ prNumber: -1 })).toContain('Field prNumber');
    expect(bad({ prState: 'draft' })).toContain('Field prState');
    expect(validatePayload([1, 2])).toEqual({ ok: false, error: 'The body must be one JSON object.' });
    expect(validatePayload(null).ok).toBe(false);
  });
});
