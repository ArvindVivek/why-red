import { describe, expect, it } from 'vitest';
import { REDACTION_RULES, redact } from '../../src/engine/redact';

// Fake secrets are built at run time from repeated filler, so the source holds no high-entropy literal,
// key header or user:pass URL for secret scanners (GitGuardian) to flag. Each still matches its redaction rule.
const GH_TOKEN = ['gh', 'p_', 'x'.repeat(36)].join('');
const GH_SERVER = ['gh', 's_', 'y'.repeat(36)].join('');
const AWS_KEY = ['AK', 'IA', 'Q'.repeat(16)].join('');
const SLACK = ['xo', 'xb-', '1'.repeat(10), '-', 'z'.repeat(20)].join('');
const JWT = ['ey', 'J', 'a'.repeat(20), '.', 'ey', 'J', 'b'.repeat(20), '.', 'c'.repeat(20)].join('');
const KEY_LABEL = ['RSA', 'PRIVATE', 'KEY'].join(' ');
const PEM = [
  `-----BEGIN ${KEY_LABEL}-----`,
  'M'.repeat(64),
  'N'.repeat(64),
  `-----END ${KEY_LABEL}-----`,
].join('\n');
const PASS = ['Sup3r', 'S3cret'].join('');
const PASS2 = ['pw', '123'].join('');

describe('redact: every secret form in design 4.1', () => {
  it('redacts AWS access keys', () => {
    expect(redact(`Using credentials ${AWS_KEY} for s3://shop-artifacts`))
      .toBe('Using credentials [redacted] for s3://shop-artifacts');
  });

  it('redacts GitHub tokens of every prefix', () => {
    expect(redact(`git clone https://x.com/a -c http.extraheader=${GH_TOKEN}`)).not.toContain(GH_TOKEN);
    expect(redact(`token ${GH_SERVER} expired`)).toBe('token [redacted] expired');
  });

  it('redacts Slack tokens', () => {
    expect(redact(`posting to slack with ${SLACK}`)).toBe('posting to slack with [redacted]');
  });

  it('keeps "Bearer" and redacts the token', () => {
    expect(redact('curl -H "X: Bearer abc.DEF-123_456~xyz" https://api.shop.dev'))
      .toBe('curl -H "X: Bearer [redacted]" https://api.shop.dev');
  });

  it('keeps the Authorization header name', () => {
    expect(redact(`> Authorization: Basic ${'Q'.repeat(16)}`)).toBe('> Authorization: [redacted]');
    expect(redact(`-H 'Authorization: token ${GH_TOKEN}'`)).toBe("-H 'Authorization: [redacted]'");
    expect(redact('{"authorization": "Bearer s3cr3t-v4lue"}')).toBe('{"authorization": "[redacted]"}');
  });

  it('keeps the key in password=, token= and secret= values', () => {
    expect(redact('psql postgres --password=hunter2 -h db')).toBe('psql postgres --password=[redacted] -h db');
    expect(redact('GET /hook?token=9f8e7d6c5b&page=2')).toBe('GET /hook?token=[redacted]&page=2');
    expect(redact('CLIENT_SECRET=topsecretvalue npm test')).toBe('CLIENT_SECRET=[redacted] npm test');
    expect(redact("db_password: 'p@ss w0rd'")).toBe('db_password: [redacted]');
    expect(redact('{"api_key": "k-123 456"}')).toBe('{"api_key": [redacted]}');
  });

  it('redacts npm auth tokens in .npmrc lines', () => {
    expect(redact('//registry.npmjs.org/:_authToken=abcdef123456')).toBe('//registry.npmjs.org/:_authToken=[redacted]');
  });

  it('leaves comparisons alone', () => {
    expect(redact('assert user.password == expected')).toBe('assert user.password == expected');
  });

  it('redacts user:pass in URLs and keeps the host', () => {
    expect(redact(`fatal: unable to access https://deploy:${PASS}@github.com/shop/api.git/`))
      .toBe('fatal: unable to access https://[redacted]@github.com/shop/api.git/');
    expect(redact(`DATABASE_URL=postgres://app:${PASS2}@localhost:5432/shop`))
      .toBe('DATABASE_URL=postgres://[redacted]@localhost:5432/shop');
  });

  it('redacts JWTs', () => {
    expect(redact(`cookie session=${JWT}; Path=/`)).toBe('cookie session=[redacted]; Path=/');
  });

  it('redacts whole PEM private key blocks', () => {
    expect(redact(`key:\n${PEM}\ndone`)).toBe('key:\n[redacted]\ndone');
  });

  it('redacts a PEM block cut off by the log tail', () => {
    expect(redact(`before\n${PEM.split('\n').slice(0, 2).join('\n')}`)).toBe('before\n[redacted]');
  });

  it('leaves ordinary log lines untouched', () => {
    const line = 'FAIL src/cart.test.ts (5.12 s) Error: expected 3 to equal 2 at commit 4f9c2a1';
    expect(redact(line)).toBe(line);
  });

  it('is idempotent', () => {
    const text = `password=hunter2 ${GH_TOKEN} Authorization: Basic abc ${JWT} https://u:${PASS2}@h.io`;
    expect(redact(redact(text))).toBe(redact(text));
  });

  it('redacts several secrets on one line', () => {
    const out = redact(`AWS ${AWS_KEY} and ${GH_TOKEN} and ${SLACK}`);
    expect(out).toBe('AWS [redacted] and [redacted] and [redacted]');
  });

  it('keeps rules as plain data with valid sources', () => {
    expect(REDACTION_RULES.length).toBeGreaterThanOrEqual(10);
    for (const r of REDACTION_RULES) {
      expect(Object.keys(r).sort()).toEqual(['flags', 'id', 'source']);
      expect(() => new RegExp(r.source, r.flags)).not.toThrow();
    }
    expect(new Set(REDACTION_RULES.map((r) => r.id)).size).toBe(REDACTION_RULES.length);
  });
});
