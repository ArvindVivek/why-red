import { describe, expect, it } from 'vitest';
import type { IngestPayload } from '../../src/contracts';
import { ERROR_LINE_MAX, EXCERPT_MAX_BYTES, LOG_TAIL_MAX_BYTES } from '../../src/engine/constants';
import { EMPTY_LOG_ERROR_LINE, extractFailures } from '../../src/engine/extract';
import { parseJunit } from '../../src/engine/junit';

const ESC = String.fromCharCode(27);
// Fake secrets are built at run time from repeated filler, so the source holds no high-entropy literal,
// key header or user:pass URL for secret scanners (GitGuardian) to flag. Each still matches its redaction rule.
const GH_TOKEN = ['gh', 'p_', 'x'.repeat(36)].join('');
const AWS_KEY = ['AK', 'IA', 'Q'.repeat(16)].join('');
const JWT = ['ey', 'J', 'a'.repeat(20), '.', 'ey', 'J', 'b'.repeat(20), '.', 'c'.repeat(20)].join('');
const PEM_BODY = 'M'.repeat(64);
const KEY_LABEL = ['OPENSSH', 'PRIVATE', 'KEY'].join(' ');

function payload(over: Partial<IngestPayload>): IngestPayload {
  return {
    ci: 'github', repo: 'shop/api', branch: 'feature/SHOP-142-coupon-field', defaultBranch: 'main',
    sha: '4f9c2a1e0b7d', job: 'test', attempt: 1, runId: '1001', runUrl: 'https://github.com/shop/api/actions/runs/1001',
    status: 'failed', startedAt: '2026-11-20T10:00:00Z', ...over,
  };
}
const fromLog = (logTail: string, over: Partial<IngestPayload> = {}) => extractFailures(payload({ logTail, ...over }));

// ---- fixtures ----

function tscLog(time: string, tempId: string, step: string): string {
  return [
    `${time} ##[group]Run ${step}`,
    `${time} ${ESC}[36;1m${step}${ESC}[0m`,
    `${time} shell: /usr/bin/bash -e {0}`,
    `${time} ##[endgroup]`,
    `${time} /home/runner/work/_temp/${tempId}.sh: line 1: tsc: command not found`,
    `${time} ##[error]Process completed with exit code 127.`,
  ].join('\n');
}

const SQLITE_TESTS = [
  ['test/orders.test.ts', 'orders', ['creates an order', 'cancels an order', 'lists orders', 'refunds an order',
    'totals an order']],
  ['test/users.test.ts', 'users', ['signs up', 'logs in', 'resets a password', 'deletes an account', 'lists users']],
  ['test/cart.test.ts', 'cart', ['adds an item', 'removes an item', 'applies a coupon', 'empties the cart']],
] as const;

function sqliteRaceLog(): string {
  const out: string[] = ['> shop-api@1.4.0 test', '> jest --ci', ''];
  for (const [file, suite, tests] of SQLITE_TESTS) {
    out.push(`FAIL ${file} (${(1.2 + tests.length / 10).toFixed(2)} s)`);
    for (const t of tests) {
      out.push(
        `  ● ${suite} › ${t}`, '',
        '    SqliteError: database is locked', '',
        '      11 | export function resetDb(db: Database) {',
        "    > 12 |   db.exec('DELETE FROM orders');",
        '         |      ^',
        '      13 | }', '',
        '      at Database.exec (node_modules/better-sqlite3/lib/methods/wrappers.js:9:14)',
        '      at resetDb (test/fixtures/db.ts:12:6)',
        '      at Object.<anonymous> (test/setup.ts:8:3)',
        '      at Promise.then.completed (node_modules/jest-circus/build/utils.js:298:28)', '',
      );
    }
  }
  out.push('Test Suites: 3 failed, 3 total', 'Tests:       14 failed, 14 total', 'Time:        3.912 s',
    'Ran all test suites.', 'Error: Process completed with exit code 1.');
  return out.join('\n');
}

function jestTimeoutLog(ms: number): string {
  return [
    'FAIL test/checkout.test.ts (12.31 s)',
    '  ● checkout › charges the card', '',
    `    thrown: "Exceeded timeout of ${ms} ms for a test.`,
    '    Add a timeout value to this test to increase the timeout, if this is a long-running test. See '
      + 'https://jestjs.io/docs/api#testname-fn-timeout."', '',
    '      19 | describe(\'checkout\', () => {',
    "    > 20 |   it('charges the card', async () => {",
    '         |   ^', '',
    '      at it (test/checkout.test.ts:20:3)',
    '      at Object.<anonymous> (test/checkout.test.ts:19:1)', '',
    'Tests:       1 failed, 8 passed, 9 total',
  ].join('\n');
}

const PYTEST_LOG = [
  '============================= test session starts ==============================',
  'platform linux -- Python 3.12.7, pytest-8.3.3, pluggy-1.5.0',
  'rootdir: /home/runner/work/shop-py/shop-py',
  'collected 12 items', '',
  'tests/test_cart.py .F.                                                   [ 25%]',
  'tests/test_coupon.py F........                                           [100%]', '',
  '=================================== FAILURES ===================================',
  '__________________________________ test_total __________________________________', '',
  '    def test_total():',
  '        cart = Cart()',
  '        cart.add("apple", 2)',
  '>       assert cart.total() == 5',
  'E       assert 4 == 5',
  'E        +  where 4 = <bound method Cart.total of <shop.cart.Cart object at 0x7f3a2b1c4d90>>()', '',
  'tests/test_cart.py:9: AssertionError',
  '___________________________ TestCoupon.test_expired ____________________________', '',
  'self = <tests.test_coupon.TestCoupon object at 0x7f3a2b1c5e20>', '',
  '    def test_expired(self):',
  '>       apply_coupon("OLD10")', '',
  'tests/test_coupon.py:14:',
  '_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _', '',
  "code = 'OLD10'", '',
  '    def apply_coupon(code):',
  '        if code not in COUPONS:',
  '>           raise KeyError(code)',
  "E           KeyError: 'OLD10'", '',
  'shop/coupon.py:22: KeyError',
  '=========================== short test summary info ============================',
  'FAILED tests/test_cart.py::test_total - assert 4 == 5',
  "FAILED tests/test_coupon.py::TestCoupon::test_expired - KeyError: 'OLD10'",
  '========================= 2 failed, 10 passed in 0.31s =========================',
  'Error: Process completed with exit code 1.',
].join('\n');

const GO_LOG = [
  '--- FAIL: TestCartTotal (0.00s)',
  '    cart_test.go:21: Total() = 4, want 5',
  '--- FAIL: TestCoupon (0.00s)',
  '    --- FAIL: TestCoupon/expired (0.00s)',
  '        coupon_test.go:33: Apply("OLD10") error = <nil>, want ErrExpired',
  '    --- FAIL: TestCoupon/unknown (0.00s)',
  '        coupon_test.go:33: Apply("NOPE") error = <nil>, want ErrUnknown',
  'FAIL',
  'FAIL\tgithub.com/shop/api/cart\t0.012s',
  'FAIL',
].join('\n');

const GO_VERBOSE_LOG = [
  '=== RUN   TestCartTotal',
  '    cart_test.go:21: Total() = 4, want 5',
  '--- FAIL: TestCartTotal (0.01s)',
  '=== RUN   TestCartEmpty',
  '--- PASS: TestCartEmpty (0.00s)',
  'FAIL',
].join('\n');

const MOCHA_LOG = [
  '  Cart',
  '    ✓ adds an item',
  '    1) applies a coupon',
  '    2) charges tax', '',
  '  1 passing (2s)',
  '  2 failing', '',
  '  1) Cart',
  '       applies a coupon:', '',
  '      AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:', '',
  '90 !== 81', '',
  '      at Context.<anonymous> (test/cart.test.js:14:12)',
  '      at process.processImmediate (node:internal/timers:483:21)', '',
  '  2) Cart',
  '       charges tax:',
  '     Error: Timeout of 2000ms exceeded. For async tests and hooks, ensure "done()" is called. '
    + '(/home/runner/work/shop/shop/test/cart.test.js)',
  '      at listOnTimeout (node:internal/timers:594:17)', '',
].join('\n');

const JUNIT = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="jest tests" tests="4" failures="2" errors="1">
  <testsuite name="orders" tests="4" failures="2" timestamp="2026-11-28T10:00:00" time="0.9">
    <testcase classname="orders creates order" name="orders creates order" time="0.01">
      <failure message="SqliteError: database is locked">SqliteError: database is locked
    at Database.exec (/home/runner/work/shop/shop/node_modules/better-sqlite3/lib/methods/wrappers.js:9:14)
    at resetDb (/home/runner/work/shop/shop/test/fixtures/db.ts:12:6)
    at Object.&lt;anonymous&gt; (/home/runner/work/shop/shop/test/setup.ts:8:3)</failure>
    </testcase>
    <testcase classname="orders" name="cancels order" time="0.02">
      <failure message="expected &quot;open&quot; to equal &quot;cancelled&quot;" type="AssertionError"><![CDATA[AssertionError: expected "open" to equal "cancelled"
    at Context.<anonymous> (test/orders.test.ts:30:5)]]></failure>
    </testcase>
    <testcase classname="tests.test_db" name="test_connect"><error message="connect ECONNREFUSED 127.0.0.1:5432&#10;retrying" type="Error"/></testcase>
    <testcase classname="orders" name="lists orders" time="0.01"/>
    <testcase classname="orders" name="skips" time="0"><skipped/></testcase>
  </testsuite>
</testsuites>`;

// ---- tests ----

describe('extractFailures: basics', () => {
  it('returns nothing for a passed run', () => {
    expect(extractFailures(payload({ status: 'passed', logTail: 'Error: boom' }))).toEqual([]);
  });

  it('gives one "other" failure for an empty or whitespace log', () => {
    for (const logTail of [undefined, '', '   \n\t\n  ']) {
      const out = extractFailures(payload({ logTail }));
      expect(out).toHaveLength(1);
      expect(out[0]).toMatchObject({ testName: null, patternClass: 'other', errorLine: EMPTY_LOG_ERROR_LINE,
        frames: [], excerpt: '' });
      expect(out[0].signatureHash).toMatch(/^[0-9a-f]{16}$/);
    }
  });

  it('gives identical output when the same log is processed twice', () => {
    for (const log of [sqliteRaceLog(), PYTEST_LOG, GO_LOG, MOCHA_LOG, tscLog('2026-11-20T10:00:01Z', 'a1', 'tsc')]) {
      expect(fromLog(log)).toEqual(fromLog(log));
    }
    expect(extractFailures(payload({ junitXml: JUNIT }))).toEqual(extractFailures(payload({ junitXml: JUNIT })));
  });

  it('sorts output by signature, then test name', () => {
    const out = fromLog(PYTEST_LOG + '\n' + GO_LOG);
    const keys = out.map((f) => `${f.signatureHash} ${f.testName ?? ''}`);
    expect(keys).toEqual([...keys].sort());
  });
});

describe('extractFailures: one signature per real cause', () => {
  it('gives two tsc logs from different repos, temp paths and timestamps one signature', () => {
    const a = fromLog(tscLog('2026-11-20T10:00:01.1234567Z', '3f2a9c1e-5b7d-4e8a-9c0f-1a2b3c4d5e6f', 'tsc --noEmit'),
      { repo: 'shop/api' });
    const b = fromLog(tscLog('2026-11-22T17:45:09.7654321Z', '8b1d4e2f-0a9c-4f7e-b6d5-c4b3a2918070',
      'npm run typecheck'), { repo: 'shop/web' });
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(a[0]).toMatchObject({ testName: null, patternClass: 'missing_tool',
      errorLine: 'tsc: command not found', frames: [] });
    expect(b[0].signatureHash).toBe(a[0].signatureHash);
  });

  it('gives one missing tool one signature whichever shell or script reported it', () => {
    const lines = [
      'sh: 1: tsc: command not found',
      'sh: 1: tsc: not found',
      '/bin/sh: line 3: tsc: command not found',
      '/usr/bin/bash: line 1: tsc: command not found',
      'scripts/build.sh: line 6: tsc: command not found',
      'bash: tsc: command not found',
      'npm run build\nsh: 1: tsc: command not found\nError: Process completed with exit code 127.',
    ];
    const out = lines.map((l) => fromLog(l));
    for (const f of out) expect(f[0]).toMatchObject({ errorLine: 'tsc: command not found', patternClass: 'missing_tool' });
    expect(new Set(out.map((f) => f[0].signatureHash)).size).toBe(1);
    expect(fromLog('sh: 1: eslint: not found')[0].signatureHash).not.toBe(out[0][0].signatureHash);
  });

  it('gives npm network timeouts one signature, not one per debug-log timestamp', () => {
    const npmLog = (stamp: string) => ['npm error code FETCH_ERROR', 'npm error errno FETCH_ERROR',
      'npm error network timeout at: http://npm-mirror.internal/yocto-queue/-/yocto-queue-0.1.0.tgz',
      `npm error A complete log of this run can be found in: /root/.npm/_logs/${stamp}-debug-0.log`].join('\n');
    const a = fromLog(npmLog('2026-11-29T03_01_48_693Z'));
    const b = fromLog(npmLog('2026-11-29T03_08_52_963Z'), { repo: 'shop/web' });
    expect(a[0]).toMatchObject({ patternClass: 'network' });
    expect(a[0].errorLine).toContain('network timeout at');
    expect(b[0].signatureHash).toBe(a[0].signatureHash);
  });

  it('gives 14 fixture-race tests on one shared SQLite file one signature and 14 test names', () => {
    const out = fromLog(sqliteRaceLog());
    expect(out).toHaveLength(14);
    expect(new Set(out.map((f) => f.signatureHash)).size).toBe(1);
    expect(new Set(out.map((f) => f.testName)).size).toBe(14);
    expect(out[0]).toMatchObject({ patternClass: 'lock', errorLine: 'SqliteError: database is locked',
      frames: ['resetDb (test/fixtures/db.ts)', 'Object.<anonymous> (test/setup.ts)'] });
    expect(out.map((f) => f.testName)).toContain('users › resets a password');
  });

  it('gives the JUnit report and the log of the same failure the same signature', () => {
    const fromXml = extractFailures(payload({ junitXml: JUNIT, logTail: 'ignored when JUnit has failures' }));
    const sqlite = fromXml.find((f) => f.testName === 'orders creates order');
    expect(sqlite?.signatureHash).toBe(fromLog(sqliteRaceLog())[0].signatureHash);
  });

  it('gives Jest timeouts with different limits one signature', () => {
    const a = fromLog(jestTimeoutLog(5000));
    expect(a).toEqual([expect.objectContaining({
      testName: 'checkout › charges the card', patternClass: 'timeout',
      errorLine: 'thrown: "Exceeded timeout of <dur> for a test.',
      frames: ['it (test/checkout.test.ts)', 'Object.<anonymous> (test/checkout.test.ts)'],
    })]);
    expect(fromLog(jestTimeoutLog(10000))[0].signatureHash).toBe(a[0].signatureHash);
  });

  it('gives registry timeouts against different hosts one signature', () => {
    const line = (ip: string) => `error An unexpected error occurred: "https://registry.yarnpkg.com/react/-/react-18.3.1.tgz: `
      + `connect ETIMEDOUT ${ip}:443".\ninfo Visit https://yarnpkg.com/en/docs/cli/install for documentation.`;
    const a = fromLog(line('104.16.27.34'));
    expect(a[0].patternClass).toBe('network');
    expect(a[0].errorLine).toContain('ETIMEDOUT <ip>:<port>');
    expect(fromLog(line('104.16.3.35'))[0].signatureHash).toBe(a[0].signatureHash);
  });

  it('counts a failure repeated in one run once', () => {
    const log = jestTimeoutLog(5000);
    const out = fromLog(`${log}\nSummary of all failing tests\n${log}`);
    expect(out).toHaveLength(1);
  });
});

describe('extractFailures: runners', () => {
  it('reads npm ETIMEDOUT as network', () => {
    const out = fromLog(['npm ERR! code ETIMEDOUT', 'npm ERR! syscall connect', 'npm ERR! errno ETIMEDOUT',
      'npm ERR! network request to https://registry.npmjs.org/react failed, reason: connect ETIMEDOUT 104.16.27.34:443',
      'Error: Process completed with exit code 1.'].join('\n'));
    expect(out).toEqual([expect.objectContaining({ testName: null, patternClass: 'network',
      errorLine: 'npm ERR! code ETIMEDOUT' })]);
  });

  it('reads a Docker pull rate limit as rate_limit', () => {
    const out = fromLog(["Unable to find image 'postgres:16' locally",
      'docker: Error response from daemon: toomanyrequests: You have reached your pull rate limit. You may increase '
        + 'the limit by authenticating and upgrading: https://www.docker.com/increase-rate-limit.',
      "See 'docker run --help'.", 'Error: Process completed with exit code 125.'].join('\n'));
    expect(out[0].patternClass).toBe('rate_limit');
    expect(out[0].errorLine).toMatch(/^docker: Error response from daemon: toomanyrequests: /);
  });

  it('reads a Node heap crash as oom', () => {
    const out = fromLog(['<--- Last few GCs --->',
      '[2231:0x5f1c2a0]    51234 ms: Mark-Compact 2046.1 (2083.4) -> 2045.3 (2083.6) MB, allocation failure',
      'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory',
      ' 1: 0xb8d0a3 node::Abort() [node]', 'Aborted (core dumped)', 'Error: Process completed with exit code 134.'].join('\n'));
    expect(out[0]).toMatchObject({ patternClass: 'oom',
      errorLine: 'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory' });
  });

  it('reads a Jest suite that failed to run as a run-level dependency failure', () => {
    const out = fromLog(['FAIL test/api.test.ts', '  ● Test suite failed to run', '',
      "    Cannot find module '../src/payments' from 'test/api.test.ts'", '',
      "    > 2 | import { charge } from '../src/payments';", '',
      '      at Resolver._throwModNotFoundError (node_modules/jest-resolve/build/resolver.js:427:11)',
      '      at Object.<anonymous> (test/api.test.ts:2:1)'].join('\n'));
    expect(out).toEqual([expect.objectContaining({ testName: null, patternClass: 'dependency',
      errorLine: "Cannot find module '../src/payments' from 'test/api.test.ts'",
      frames: ['Object.<anonymous> (test/api.test.ts)'] })]);
  });

  it('reads pytest sections, prefers the E lines and names tests by node id', () => {
    const out = fromLog(PYTEST_LOG);
    expect(out).toHaveLength(2);
    const total = out.find((f) => f.testName === 'tests/test_cart.py::test_total');
    const coupon = out.find((f) => f.testName === 'tests/test_coupon.py::TestCoupon::test_expired');
    expect(total).toMatchObject({ patternClass: 'assertion', errorLine: 'assert 4 == 5',
      frames: ['tests/test_cart.py'] });
    expect(coupon).toMatchObject({ patternClass: 'exception', errorLine: "KeyError: 'OLD10'",
      frames: ['shop/coupon.py'] });
  });

  it('reads pytest summary lines when tracebacks are off', () => {
    const out = fromLog(['tests/test_cart.py F', '=== short test summary info ===',
      'FAILED tests/test_cart.py::test_total - AssertionError: assert 4 == 5', '=== 1 failed in 0.12s ==='].join('\n'));
    expect(out).toEqual([expect.objectContaining({ testName: 'tests/test_cart.py::test_total',
      patternClass: 'assertion', errorLine: 'AssertionError: assert 4 == 5' })]);
  });

  it('reads Go failures, keeps subtests and drops the parent that only failed through them', () => {
    const out = fromLog(GO_LOG);
    expect(out.map((f) => f.testName).sort()).toEqual(['TestCartTotal', 'TestCoupon/expired', 'TestCoupon/unknown']);
    const total = out.find((f) => f.testName === 'TestCartTotal');
    expect(total).toMatchObject({ patternClass: 'assertion', errorLine: 'cart_test.go: Total() = 4, want 5' });
  });

  it('gives Go verbose and plain output the same signature', () => {
    const plain = fromLog(GO_LOG).find((f) => f.testName === 'TestCartTotal');
    const verbose = fromLog(GO_VERBOSE_LOG);
    expect(verbose).toHaveLength(1);
    expect(verbose[0].signatureHash).toBe(plain?.signatureHash);
  });

  it('reads mocha numbered failures with their full titles', () => {
    const out = fromLog(MOCHA_LOG);
    expect(out).toHaveLength(2);
    expect(out.find((f) => f.testName === 'Cart › applies a coupon')).toMatchObject({ patternClass: 'assertion',
      errorLine: 'AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:',
      frames: ['Context.<anonymous> (test/cart.test.js)'] });
    expect(out.find((f) => f.testName === 'Cart › charges tax')).toMatchObject({ patternClass: 'timeout',
      frames: [] });
  });

  it('uses JUnit failures and errors when junitXml is present', () => {
    const out = extractFailures(payload({ junitXml: JUNIT }));
    expect(out.map((f) => f.testName).sort()).toEqual(['orders creates order', 'orders.cancels order',
      'tests.test_db.test_connect']);
    expect(out.find((f) => f.testName === 'orders.cancels order')).toMatchObject({ patternClass: 'assertion',
      errorLine: 'AssertionError: expected "open" to equal "cancelled"',
      frames: ['Context.<anonymous> (test/orders.test.ts)'] });
    expect(out.find((f) => f.testName === 'tests.test_db.test_connect')).toMatchObject({ patternClass: 'network',
      errorLine: 'connect ECONNREFUSED <ip>:<port>' });
  });

  it('falls back to the log when the JUnit report has no failures', () => {
    const xml = '<testsuite><testcase classname="a" name="b"/></testsuite>';
    expect(extractFailures(payload({ junitXml: xml, logTail: jestTimeoutLog(5000) }))[0].patternClass).toBe('timeout');
  });
});

describe('extractFailures: fallback and exit lines', () => {
  it('uses the last non-empty line before the exit code, class other', () => {
    const out = fromLog(['> shop@1.0.0 build', '> node scripts/build.mjs', '', 'Building 14 pages...',
      'Page /checkout could not be rendered.', '', 'npm ERR! Lifecycle script `build` failed with error:',
      'npm ERR! code 1', 'Error: Process completed with exit code 1.', 'Post job cleanup.'].join('\n'));
    expect(out).toEqual([expect.objectContaining({ testName: null, patternClass: 'other',
      errorLine: 'Page /checkout could not be rendered.', frames: [] })]);
  });

  it('never makes "exit code 1" the error line when a real line exists', () => {
    const out = fromLog(['Building...', 'Bundle size check: 812 kB is over the 500 kB budget',
      'Error: Process completed with exit code 1.'].join('\n'));
    expect(out[0].errorLine).toBe('Bundle size check: 812 kB is over the 500 kB budget');
  });

  it('reads a bare exit 127 as a missing tool', () => {
    expect(fromLog('Error: Process completed with exit code 127.')[0].patternClass).toBe('missing_tool');
  });

  it('prefers the more specific class over an earlier generic error', () => {
    const out = fromLog(['Error: request failed', 'Error: connect ECONNRESET 10.0.0.4:443',
      'Error: Process completed with exit code 1.'].join('\n'));
    expect(out[0]).toMatchObject({ patternClass: 'network', errorLine: 'Error: connect ECONNRESET <ip>:<port>' });
  });
});

describe('extractFailures: redaction before storage', () => {
  const secretLog = [
    `export AWS_ACCESS_KEY_ID=${AWS_KEY}`,
    `curl -H "Authorization: Bearer ${JWT}" https://api.shop.dev/health`,
    'DB_PASSWORD=hunter2 ./migrate',
    `-----BEGIN ${KEY_LABEL}-----`, PEM_BODY, `-----END ${KEY_LABEL}-----`,
    `fatal: unable to access 'https://deploy:${GH_TOKEN}@github.com/shop/api.git/': Could not resolve host: github.com`,
    `remote: token ${GH_TOKEN} rejected`,
    'Error: Process completed with exit code 128.',
  ].join('\n');

  it('keeps every secret out of errorLine and excerpt', () => {
    const [f] = fromLog(secretLog);
    expect(f.patternClass).toBe('network');
    expect(f.errorLine).toBe("fatal: unable to access 'https://[redacted]@github.com/shop/api.git/': "
      + 'Could not resolve host: github.com');
    const stored = `${f.errorLine}\n${f.excerpt}\n${f.frames.join('\n')}`;
    for (const secret of [AWS_KEY, JWT, 'hunter2', PEM_BODY, GH_TOKEN, 'deploy:']) expect(stored).not.toContain(secret);
    expect(f.excerpt).toContain('DB_PASSWORD=[redacted]');
    expect(f.excerpt).toContain('Authorization: [redacted]');
  });

  it('keeps secrets out of JUnit messages, even entity-encoded ones', () => {
    const xml = `<testsuite><testcase classname="db" name="login"><failure message="Error: login failed for `
      + `password=&quot;hunter2&quot; with ${GH_TOKEN}"/></testcase></testsuite>`;
    const [f] = extractFailures(payload({ junitXml: xml }));
    expect(f.errorLine).toBe('Error: login failed for password=[redacted] with [redacted]');
    expect(f.excerpt).not.toContain('hunter2');
  });

  it('keeps entity-encoded secrets out of the stored JUnit test name', () => {
    // "&#103;" decodes to "g": the raw XML holds no token, the decoded name does.
    const encodedToken = `&#103;${GH_TOKEN.slice(1)}`;
    const xml = `<testsuite><testcase classname="db" name="login as password=&quot;hunter2&quot; with `
      + `${encodedToken}"><failure message="Error: login failed"/></testcase></testsuite>`;
    const [f] = extractFailures(payload({ junitXml: xml }));
    expect(f.testName).toBe('db.login as password=[redacted] with [redacted]');
    const stored = JSON.stringify(f);
    for (const secret of ['hunter2', GH_TOKEN]) expect(stored).not.toContain(secret);
  });

  it('keeps the excerpt raw (not normalized) apart from colors and runner timestamps', () => {
    const [f] = fromLog(tscLog('2026-11-20T10:00:01.1234567Z', '3f2a9c1e-5b7d-4e8a-9c0f-1a2b3c4d5e6f', 'tsc'));
    expect(f.excerpt).toContain('/home/runner/work/_temp/3f2a9c1e-5b7d-4e8a-9c0f-1a2b3c4d5e6f.sh: line 1:');
    expect(f.excerpt).not.toContain(ESC);
    expect(f.excerpt).not.toContain('2026-11-20T10:00:01');
  });
});

describe('extractFailures: size limits', () => {
  it('cuts the error line to ERROR_LINE_MAX characters', () => {
    const [f] = fromLog(`TypeError: ${'é'.repeat(800)}`);
    expect(Array.from(f.errorLine)).toHaveLength(ERROR_LINE_MAX);
  });

  it('keeps the excerpt within EXCERPT_MAX_BYTES without breaking a character', () => {
    const body = Array.from({ length: 400 }, (_, i) => `      ✓ step ${i} 日本語のログ`).join('\n');
    const [f] = fromLog(`  ● big › test\n\n    TypeError: boom\n${body}`);
    expect(Buffer.byteLength(f.excerpt, 'utf8')).toBeLessThanOrEqual(EXCERPT_MAX_BYTES);
    expect(f.excerpt.split('\n')[0]).toBe('TypeError: boom');
    // Whole lines only: the last kept line is complete, so no character was cut in half.
    expect(f.excerpt.split('\n').at(-1)).toMatch(/^\s*✓ step \d+ 日本語のログ$/);
    expect(f.excerpt).not.toContain('�');
  });

  it('keeps only the last LOG_TAIL_MAX_BYTES of the log', () => {
    const filler = Array.from({ length: 6000 }, () => '✓ ok 日本').join('\n');
    const log = `Error: connect ECONNRESET 10.0.0.1:443\n${filler}\nTypeError: late failure`;
    expect(Buffer.byteLength(log, 'utf8')).toBeGreaterThan(LOG_TAIL_MAX_BYTES);
    const [f] = fromLog(log);
    expect(f).toMatchObject({ patternClass: 'exception', errorLine: 'TypeError: late failure' });
    expect(f.excerpt).not.toContain('�');
  });
});

describe('parseJunit', () => {
  it('reads failures and errors, joins class and name, decodes entities and CDATA', () => {
    expect(parseJunit(JUNIT)).toEqual([
      { testName: 'orders creates order', message: 'SqliteError: database is locked',
        body: expect.stringContaining('at Object.<anonymous> (/home/runner/work/shop/shop/test/setup.ts:8:3)') },
      { testName: 'orders.cancels order', message: 'expected "open" to equal "cancelled"',
        body: 'AssertionError: expected "open" to equal "cancelled"\n    at Context.<anonymous> (test/orders.test.ts:30:5)' },
      { testName: 'tests.test_db.test_connect', message: 'connect ECONNREFUSED 127.0.0.1:5432\nretrying', body: '' },
    ]);
  });

  it('survives a report cut off mid-testcase', () => {
    const cut = '<testcase classname="a" name="b"><failure message="boom">Error: boom\n   at x (a.js:1:2)';
    expect(parseJunit(cut)).toEqual([{ testName: 'a.b', message: 'boom', body: 'Error: boom\n   at x (a.js:1:2)' }]);
  });

  it('redacts every decoded field, the test name included', () => {
    const xml = '<testcase classname="auth password=&quot;s3cret&quot;" name="token AKIA&#73;OSFODNN7EXAMPLE">'
      + '<failure message="secret=&quot;hunter2&quot;">DB_PASSWORD=&quot;x&quot;</failure></testcase>';
    expect(parseJunit(xml)).toEqual([{ testName: 'auth password=[redacted].token [redacted]',
      message: 'secret=[redacted]', body: 'DB_PASSWORD=[redacted]' }]);
  });

  it('returns nothing for malformed or passing input', () => {
    expect(parseJunit('not xml at all')).toEqual([]);
    expect(parseJunit('<testsuite><testcase name="ok"/></testsuite>')).toEqual([]);
  });
});
