import { describe, expect, it } from 'vitest';
import { normalize, stripAnsi, stripShellPrefix } from '../../src/engine/normalize';
import { framesAfter } from '../../src/engine/frames';
import { signatureOf } from '../../src/engine/signature';
import { classify, PATTERNS } from '../../src/engine/patterns';
import type { PatternClass } from '../../src/contracts';

const ESC = String.fromCharCode(27);

describe('normalize (design 4.1 step 2)', () => {
  it('strips ANSI color codes', () => {
    expect(normalize(`${ESC}[31m${ESC}[1mFAIL${ESC}[22m${ESC}[39m src/a.test.ts`)).toBe('FAIL src/a.test.ts');
    expect(stripAnsi(`${ESC}[36;1mtsc --noEmit${ESC}[0m`)).toBe('tsc --noEmit');
  });

  it('replaces ISO, common log, syslog and clock timestamps', () => {
    expect(normalize('2026-11-28T10:04:51.1234567Z starting')).toBe('<time> starting');
    expect(normalize('at 2026-11-28 10:04:51+00:00 done')).toBe('at <time> done');
    expect(normalize('[28/Nov/2026:10:04:51 +0000] GET /')).toBe('[<time>] GET /');
    expect(normalize('Nov 28 10:04:51 runner kernel: oom')).toBe('<time> runner kernel: oom');
    expect(normalize('[10:04:51 AM] Starting compilation')).toBe('[<time>] Starting compilation');
  });

  it('replaces durations', () => {
    expect(normalize('Done in 3.21s')).toBe('Done in <dur>');
    expect(normalize('✕ adds item (52 ms)')).toBe('✕ adds item (<dur>)');
    expect(normalize('Error: Timeout of 2000ms exceeded.')).toBe('Error: Timeout of <dur> exceeded.');
    expect(normalize('--- FAIL: TestCart (0.00s)')).toBe('--- FAIL: TestCart (<dur>)');
  });

  it('replaces hex runs of 7 or more characters but not short ones or hex-letter words', () => {
    expect(normalize('HEAD is now at 4f9c2a1e merge')).toBe('HEAD is now at <hex> merge');
    expect(normalize('sha256:9b2f1c3d4e5f60718293a4b5c6d7e8f9 pulled')).toBe('sha256:<hex> pulled');
    expect(normalize('code 4f9c2a is short')).toBe('code 4f9c2a is short');
    expect(normalize('the file was defaced')).toBe('the file was defaced');
  });

  it('replaces UUIDs and memory addresses', () => {
    expect(normalize('job 3f2a9c1e-5b7d-4e8a-9c0f-1a2b3c4d5e6f failed')).toBe('job <uuid> failed');
    expect(normalize('<Cart object at 0x7f3a2b1c4d90>')).toBe('<Cart object at <addr>>');
  });

  it('replaces ports and IPv4 addresses', () => {
    expect(normalize('connect ECONNREFUSED 127.0.0.1:5432')).toBe('connect ECONNREFUSED <ip>:<port>');
    expect(normalize('connect ETIMEDOUT 104.16.27.34:443')).toBe(normalize('connect ETIMEDOUT 104.16.3.35:443'));
    expect(normalize('listen EADDRINUSE: address already in use :::3000'))
      .toBe('listen EADDRINUSE: address already in use :::<port>');
    expect(normalize('GET https://registry.npmjs.org:443/react')).toBe('GET https://registry.npmjs.org:<port>/react');
  });

  it('replaces temp paths on Linux, macOS, Windows and GitHub runners', () => {
    expect(normalize('/home/runner/work/_temp/3f2a9c1e-5b7d.sh: line 1: tsc: command not found'))
      .toBe('<tmp>: line 1: tsc: command not found');
    expect(normalize('open /tmp/jest_rs/haste-map-a1b2 failed')).toBe('open <tmp> failed');
    expect(normalize('at /var/folders/xy/k2_9m0000gn/T/vitest-123/a.js:3:4')).toBe('at <tmp>');
    expect(normalize('C:\\Users\\runneradmin\\AppData\\Local\\Temp\\npm-123\\x.log written'))
      .toBe('<tmp> written');
    expect(normalize('D:\\a\\_temp\\b7c1.ps1: exit 1')).toBe('<tmp>: exit 1');
  });

  it('makes checkout roots repo-relative', () => {
    expect(normalize('/home/runner/work/shop-api/shop-api/src/cart.ts(12,5): error TS2322: bad'))
      .toBe('src/cart.ts: error TS2322: bad');
    expect(normalize('/opt/atlassian/pipelines/agent/build/src/cart.ts:12:5')).toBe('src/cart.ts');
  });

  it('drops line and column numbers', () => {
    expect(normalize('at Object.<anonymous> (src/cart.test.ts:12:17)')).toBe('at Object.<anonymous> (src/cart.test.ts)');
    expect(normalize('./cart.go:20: undefined: applyCoupon')).toBe('./cart.go: undefined: applyCoupon');
    expect(normalize('tests/test_cart.py:9: AssertionError')).toBe('tests/test_cart.py: AssertionError');
  });

  it('collapses whitespace and trims', () => {
    expect(normalize('  E       assert 4 ==\t5  ')).toBe('E assert 4 == 5');
  });

  it('is idempotent', () => {
    const line = '2026-11-28T10:00:00Z /tmp/x 4f9c2a1e 127.0.0.1:8080 in 3s a.ts:1:2';
    expect(normalize(normalize(line))).toBe(normalize(line));
  });
});

describe('patterns (design 4.2)', () => {
  const cases: [string, PatternClass][] = [
    ['Error: toomanyrequests: You have reached your pull rate limit.', 'rate_limit'],
    ['npm ERR! 429 Too Many Requests - GET https://registry.npmjs.org/react', 'rate_limit'],
    ['npm ERR! network request to https://registry.npmjs.org/x failed, reason: connect ETIMEDOUT', 'network'],
    ['Error: getaddrinfo EAI_AGAIN registry.npmjs.org', 'network'],
    ['/home/runner/work/_temp/a.sh: line 1: tsc: command not found', 'missing_tool'],
    ['sh: 1: tsc: not found', 'missing_tool'],
    ['Error: Process completed with exit code 127.', 'missing_tool'],
    ['FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory', 'oom'],
    ['Error: Process completed with exit code 137.', 'oom'],
    ['Error: listen EADDRINUSE: address already in use :::3000', 'port'],
    ['SqliteError: SQLITE_BUSY: database is locked', 'lock'],
    ['thrown: "Exceeded timeout of 5000 ms for a test.', 'timeout'],
    ['Error: Timeout of 2000ms exceeded. For async tests and hooks, ensure "done()" is called', 'timeout'],
    ["ModuleNotFoundError: No module named 'requests'", 'dependency'],
    ['npm ERR! code ERESOLVE', 'dependency'],
    ["src/cart.ts(3,5): error TS2322: Type 'string' is not assignable to type 'number'.", 'compile'],
    ['E       AssertionError: assert 4 == 5', 'assertion'],
    ['expect(received).toBe(expected) // Object.is equality', 'assertion'],
    ['panic: runtime error: index out of range [3] with length 3', 'exception'],
    ["TypeError: Cannot read properties of undefined (reading 'id')", 'exception'],
  ];
  it.each(cases)('classifies %s', (line, cls) => {
    expect(classify(line)?.pattern.patternClass).toBe(cls);
  });

  it('returns null for an ordinary line', () => {
    expect(classify('Tests: 3 passed, 3 total')).toBeNull();
  });

  it('orders patterns by the priority in design 4.2', () => {
    const order: PatternClass[] = ['rate_limit', 'network', 'missing_tool', 'oom', 'port', 'lock', 'timeout',
      'dependency', 'compile', 'assertion', 'exception'];
    const seen = PATTERNS.map((p) => order.indexOf(p.patternClass));
    expect(seen.every((v, i) => v >= 0 && (i === 0 || v >= seen[i - 1]))).toBe(true);
    expect(PATTERNS.length).toBeGreaterThanOrEqual(18);
  });
});

describe('frames and signature', () => {
  it('reads JS, Java, Python and Go frames without line numbers and skips library frames', () => {
    const lines = [
      'Error: boom',
      '    at Database.exec (node_modules/better-sqlite3/lib/methods/wrappers.js:9:14)',
      '    at resetDb (/home/runner/work/shop/shop/test/fixtures/db.ts:13:8)',
      '    at processTicksAndRejections (node:internal/process/task_queues:95:5)',
      '    at com.shop.Cart.total(Cart.java:42)',
      '  File "/app/shop/cart.py", line 12, in total',
    ];
    expect(framesAfter(lines, 0)).toEqual(['resetDb (test/fixtures/db.ts)', 'com.shop.Cart.total (Cart.java)',
      'total (/app/shop/cart.py)']);
    expect(framesAfter(['panic: x', 'main.apply(0xc000012345)', '\t/src/cart/cart.go:12 +0x1d'], 0))
      .toEqual(['main.apply (/src/cart/cart.go)']);
  });

  it('takes Python frames from above the error when nothing follows it', () => {
    const lines = ['Traceback (most recent call last):', '  File "app.py", line 3, in <module>',
      '  File "shop/cart.py", line 9, in total', 'ValueError: empty cart'];
    expect(framesAfter(lines, 3)).toEqual(['total (shop/cart.py)', '<module> (app.py)']);
  });

  it('hashes error line and frames, never the test name, to 16 hex characters', () => {
    const sig = signatureOf('SqliteError: database is locked', ['resetDb (test/fixtures/db.ts)']);
    expect(sig).toMatch(/^[0-9a-f]{16}$/);
    expect(signatureOf('SqliteError: database is locked', ['resetDb (test/fixtures/db.ts)'])).toBe(sig);
    expect(signatureOf('SqliteError: database is locked', [])).not.toBe(sig);
  });
});

describe('stripShellPrefix', () => {
  it('drops the shell or script prefix and its line number', () => {
    expect(stripShellPrefix('sh: 1: tsc: command not found')).toBe('tsc: command not found');
    expect(stripShellPrefix('<tmp>: line 1: tsc: command not found')).toBe('tsc: command not found');
    expect(stripShellPrefix('deploy/run.bash: line 12: kubectl: not found')).toBe('kubectl: command not found');
    expect(stripShellPrefix('bash[42]: line 3: set: -o: invalid option')).toBe('set: -o: invalid option');
  });

  it('leaves lines that are not a shell report alone', () => {
    expect(stripShellPrefix('Error: tsc: not found in cache')).toBe('Error: tsc: not found in cache');
    expect(stripShellPrefix('src/a.ts: error TS2304')).toBe('src/a.ts: error TS2304');
    expect(stripShellPrefix('bash: line: syntax error')).toBe('bash: line: syntax error');
  });
});
