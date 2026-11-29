import { describe, expect, it } from 'vitest';
import { REDACTION_RULES, redact } from '../../src/engine/redact';

// Fake secrets are assembled from pieces so the repo never holds a literal that secret scanners flag.
const GH_TOKEN = 'gh' + 'p_' + 'R8xk2Vq9LmZ3Tn7Wc4Yb1Hs6Jd0Fg5Pa2Qe8';
const GH_SERVER = 'gh' + 's_' + 'K3mN8pQ2rS7tU1vW6xY0zA4bC9dE5fG3hJ7k';
const AWS_KEY = 'AK' + 'IA' + 'Q3EGRV7TWX2LZK4N';
const SLACK = 'xo' + 'xb-' + '2048-1357924680-' + 'AbCdEfGhIjKlMnOpQrSt';
const JWT = 'ey' + 'JhbGciOiJIUzI1NiJ9.' + 'eyJzdWIiOiJjaS1ib3QiLCJleHAiOjE3OTk5OTk5OTl9.'
  + 'kB3vT9cN2mQ7xR4pL8sW1yZ6aD0fH5jE3gU9iO2tYw';
const PEM = [
  '-----BEGIN RSA PRIVATE KEY-----',
  'MIIEowIBAAKCAQEAzQ8hX2kP9yT3vN7mQ1rL5sW8cJ4bF6gH0dK2eA9iU3oY7tZx',
  'b1Cv5Nm8Lq2Pr4St6Uw8Xy0Za2Bc4De6Fg8Hi0Jk2Lm4No6Pq8Rs0Tu2Vw4Xy6Za',
  '-----END RSA PRIVATE KEY-----',
].join('\n');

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
    expect(redact('> Authorization: Basic dXNlcjpodW50ZXIy')).toBe('> Authorization: [redacted]');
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
    expect(redact('fatal: unable to access https://deploy:Sup3rS3cret@github.com/shop/api.git/'))
      .toBe('fatal: unable to access https://[redacted]@github.com/shop/api.git/');
    expect(redact('DATABASE_URL=postgres://app:pw123@localhost:5432/shop'))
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
    const text = `password=hunter2 ${GH_TOKEN} Authorization: Basic abc ${JWT} https://u:p@h.io`;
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
