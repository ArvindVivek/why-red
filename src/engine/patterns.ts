// Error-line patterns (design 4.2), modeled on Red Hat's 22. Plain data so rules_hash can hash them.
// Order is priority: the most specific causes come first, so a generic "Error:" never hides an outage or a lock.
// Patterns run on raw (redacted, color-free) lines, so they see real numbers like "5000 ms".
// No pattern may use an unbounded ".*" or ".+": logs are untrusted input, and a repeated prefix on a long line
// made those backtrack quadratically (seconds per 100 KB line). Gaps use bounded classes like [^\n]{0,200}.
import type { PatternClass } from '../contracts';
import { CLASSIFY_LINE_MAX } from './constants';

export interface ErrorPattern { id: string; source: string; flags: string; patternClass: PatternClass }

// "exit code 127", "exited with code 137", "Exit status 1", "exit status 2".
const EXIT = '(?:exit(?:ed)?(?: with)?(?: code| status)?|code)[ :=]*';

export const PATTERNS: readonly ErrorPattern[] = [
  {
    id: 'rate-limit-429',
    source: '\\b(?:HTTP(?:/[\\d.]+)?|status(?: code)?|code|response|error)[ :=]*429\\b|\\b429 Too Many Requests'
      + '|Too Many Requests',
    flags: 'i',
    patternClass: 'rate_limit',
  },
  {
    id: 'rate-limit-named',
    source: 'toomanyrequests|rate limit(?:ed| exceeded)|API rate limit|secondary rate limit',
    flags: 'i',
    patternClass: 'rate_limit',
  },
  {
    id: 'network-errno',
    source: '\\b(?:ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|EPIPE)\\b',
    flags: '',
    patternClass: 'network',
  },
  {
    id: 'network-named',
    source: 'getaddrinfo|socket hang up|Could not resolve host|Temporary failure in name resolution'
      // Addresses hold colons ("[2600:1f18::1]:443"), so the gap is any run of at most 200 characters.
      + '|Connection reset by peer|TLS handshake timeout|dial tcp[^\\n]{0,200}: i/o timeout|Network is unreachable'
      // npm's FETCH_ERROR wording ("npm error network timeout at: <url>"); without it the line falls back to npm's
      // "A complete log ... <timestamp>-debug-0.log" trailer, and every run gets its own signature.
      + '|\\bnetwork timeout at\\b',
    flags: 'i',
    patternClass: 'network',
  },
  {
    id: 'missing-tool-not-found',
    source: 'command not found|\\b(?:sh|bash|dash|zsh): (?:line )?\\d+: \\S+: (?:command )?not found'
      + '|is not recognized as an internal or external command',
    flags: 'i',
    patternClass: 'missing_tool',
  },
  { id: 'missing-tool-exit-127', source: `\\b${EXIT}127\\b`, flags: 'i', patternClass: 'missing_tool' },
  {
    id: 'oom-heap',
    source: 'JavaScript heap out of memory|Allocation failed - |OutOfMemoryError|\\bMemoryError\\b'
      + '|Cannot allocate memory|\\bout of memory\\b',
    flags: 'i',
    patternClass: 'oom',
  },
  { id: 'oom-killed', source: `\\b${EXIT}137\\b|OOMKilled|^\\s*Killed\\s*$`, flags: 'i', patternClass: 'oom' },
  {
    id: 'port-in-use',
    source: 'EADDRINUSE|address already in use|port is already allocated',
    flags: 'i',
    patternClass: 'port',
  },
  {
    id: 'lock-sqlite',
    source: 'SQLITE_BUSY|SQLITE_LOCKED|database is locked|database table is locked',
    flags: 'i',
    patternClass: 'lock',
  },
  {
    id: 'lock-named',
    source: '\\bdeadlock\\b|Lock wait timeout exceeded|could not obtain lock|index\\.lock\'?: File exists',
    flags: 'i',
    patternClass: 'lock',
  },
  { id: 'timeout-jest', source: 'Exceeded timeout of \\d+ ?ms', flags: 'i', patternClass: 'timeout' },
  { id: 'timeout-mocha', source: 'Timeout of \\d+ ?ms exceeded', flags: 'i', patternClass: 'timeout' },
  {
    id: 'timeout-named',
    source: '\\bexceeded timeout\\b|deadline exceeded|\\btimed out\\b|TimeoutError|test timed out after',
    flags: 'i',
    patternClass: 'timeout',
  },
  {
    id: 'dependency-module',
    source: 'ModuleNotFoundError|\\bImportError\\b|Cannot find module|Module not found|ERR_MODULE_NOT_FOUND'
      + '|cannot find package|no required module provides package',
    flags: '',
    patternClass: 'dependency',
  },
  {
    id: 'dependency-resolve',
    source: 'No matching distribution|Could not find a version that satisfies|\\bERESOLVE\\b'
      + '|unable to resolve dependency tree|\\bE404\\b|ETARGET|No matching version found',
    flags: '',
    patternClass: 'dependency',
  },
  { id: 'compile-ts', source: '\\berror TS\\d+:', flags: '', patternClass: 'compile' },
  {
    id: 'compile-named',
    source: 'SyntaxError|IndentationError|cannot find symbol|\\bundefined: \\S|error\\[E\\d{4}\\]'
      + '|Failed to compile|compilation failed',
    flags: '',
    patternClass: 'compile',
  },
  {
    id: 'assertion-error',
    source: 'AssertionError|AssertError|[Aa]ssertion failed|\\bassert\\b',
    flags: '',
    patternClass: 'assertion',
  },
  {
    id: 'assertion-expect',
    // Nested calls ("expect(screen.getByText(x))") rule out [^)], so the argument is any run of at most 200 chars.
    source: '\\bexpect\\([^\\n]{0,200}\\)\\.(?:not\\.|resolves\\.|rejects\\.)?\\w+\\(|^\\s*Expected\\b\\s{0,200}\\S',
    flags: '',
    patternClass: 'assertion',
  },
  { id: 'assertion-go-fail', source: '^\\s*--- FAIL: ', flags: '', patternClass: 'assertion' },
  { id: 'exception-panic', source: '\\bpanic: ', flags: '', patternClass: 'exception' },
  // A named error ("TypeError: x", "java.lang.NullPointerException") outranks the "Traceback" banner line.
  {
    id: 'exception-named',
    source: '\\b[A-Z][A-Za-z0-9_]*(?:Error|Exception)\\b|Exception in thread',
    flags: '',
    patternClass: 'exception',
  },
  { id: 'exception-generic', source: '\\b(?:[Ee]rror|ERROR|[Ff]atal|FATAL):\\s', flags: '', patternClass: 'exception' },
  { id: 'exception-traceback', source: 'Traceback \\(most recent call last\\)', flags: '', patternClass: 'exception' },
];

const COMPILED = PATTERNS.map((p) => new RegExp(p.source, p.flags));

/** Index in PATTERNS of the first pattern the line matches (lower is more specific), or -1. */
export function classifyIndex(line: string): number {
  const head = line.length > CLASSIFY_LINE_MAX ? line.slice(0, CLASSIFY_LINE_MAX) : line;
  return COMPILED.findIndex((re) => re.test(head));
}

export function classify(line: string): { pattern: ErrorPattern } | null {
  const i = classifyIndex(line);
  return i < 0 ? null : { pattern: PATTERNS[i] };
}
