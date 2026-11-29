// Failure extraction (design 4.1-4.2): one failed run's log or JUnit XML becomes one ExtractedFailure per
// (signature, test name). Redaction runs first, on the whole text, so no secret reaches errorLine or excerpt.
import type { ExtractedFailure, IngestPayload, PatternClass } from '../contracts';
import { ERROR_LINE_MAX, EXCERPT_MAX_BYTES, LOG_TAIL_MAX_BYTES } from './constants';
import { framesAfter } from './frames';
import { parseJunit } from './junit';
import { normalize, stripAnsi } from './normalize';
import { PATTERNS, classifyIndex } from './patterns';
import { redact } from './redact';
import { signatureOf } from './signature';

export const EMPTY_LOG_ERROR_LINE = 'The build failed with no log output.';

interface Block {
  testName: string | null;
  /** Redacted, color-free lines of this failure, without the runner's header line. */
  lines: string[];
  /** Last resort error line when the block has no text (a Go test that failed silently). */
  header?: string;
  /** When some lines match, only they may be the error line (pytest marks its real error with "E   "). */
  focus?: RegExp;
  /** Class when no line matches a pattern: a Go "--- FAIL" is a failed check. */
  fallbackClass?: PatternClass;
  runLevel?: boolean;
}

// The runner's own "it exited" lines. They say nothing about the cause, except exit 127 (missing tool) and
// 137 (killed for memory), so they never become an "Error:" error line that would merge unrelated failures.
const EXIT_LINE = /\b(?:exit(?:ed)?(?: with)? (?:code|status)|ELIFECYCLE|Command failed with exit code)\b|^make(?:\[\d+\])?: \*\*\*/i;
const EXIT_CLASSES: ReadonlySet<PatternClass> = new Set<PatternClass>(['missing_tool', 'oom']);
// Wrapper chatter skipped when falling back to "the last line before the exit code".
const NOISE_LINE = /^(?:npm (?:ERR!|error)|##\[)/;
const GITHUB_TIME_PREFIX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z ?/;
// Context kept above the error line in the excerpt: a matched line is the cause, so a few lines suffice; a
// fallback line is just the last output, so more of what led up to it is kept.
const EXCERPT_BEFORE_MATCH = 5;
const EXCERPT_BEFORE_FALLBACK = 20;

// ---- bytes (UTF-8 safe) ----

function tailBytes(text: string, max: number): string {
  const buf = Buffer.from(text, 'utf8');
  if (buf.length <= max) return text;
  let start = buf.length - max;
  while (start < buf.length && (buf[start] & 0xc0) === 0x80) start++;
  return buf.subarray(start).toString('utf8');
}

function headBytes(text: string, max: number): string {
  const buf = Buffer.from(text, 'utf8');
  if (buf.length <= max) return text;
  let end = max;
  while (end > 0 && (buf[end] & 0xc0) === 0x80) end--;
  return buf.subarray(0, end).toString('utf8');
}

function cleanLines(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').split('\n')
    .map((l) => stripAnsi(l).replace(GITHUB_TIME_PREFIX, '').replace(/\s+$/, ''));
}

function indentOf(line: string): number {
  return /^\s*/.exec(line)?.[0].length ?? 0;
}

// ---- per-runner test blocks ----

const JEST_HEADER = /^\s*● (.+)$/;
const JEST_END = /^\s*(?:PASS|FAIL) \S|^(?:Test Suites|Tests|Snapshots|Time):|^Ran all test suites|^Summary of all failing tests/;

function jestBlocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let cur: Block | null = null;
  for (const line of lines) {
    const h = JEST_HEADER.exec(line);
    if (h || JEST_END.test(line)) {
      if (cur) out.push(cur);
      cur = null;
      const name = h?.[1].trim();
      if (name && name !== 'Console') cur = { testName: name === 'Test suite failed to run' ? null : name, lines: [] };
    } else if (cur) {
      cur.lines.push(line);
    }
  }
  if (cur) out.push(cur);
  return out;
}

const PYTEST_SECTION = /^_{3,} (.+?) _{3,}$/;
const PYTEST_BANNER = /^={3,}/;
const PYTEST_SUMMARY = /^(?:FAILED|ERROR) (\S+?::\S+)(?: - (.*))?$/;
const PYTEST_ERROR = /^E\s+/;

function pytestBlocks(lines: string[]): Block[] {
  const nodeIds = new Map<string, string>();
  const summary: Block[] = [];
  for (const line of lines) {
    const m = PYTEST_SUMMARY.exec(line);
    if (!m) continue;
    nodeIds.set(m[1].split('::').slice(1).join('.'), m[1]);
    summary.push({ testName: m[1], lines: [m[2] ?? ''], header: line });
  }
  const out: Block[] = [];
  let cur: Block | null = null;
  for (const line of lines) {
    const s = PYTEST_SECTION.exec(line);
    if (s || PYTEST_BANNER.test(line)) {
      if (cur) out.push(cur);
      cur = null;
      if (s) {
        const name = s[1].replace(/^ERROR at (?:setup|teardown) of /, '');
        cur = { testName: nodeIds.get(name) ?? name, lines: [], header: line, focus: PYTEST_ERROR };
      }
    } else if (cur) {
      cur.lines.push(line);
    }
  }
  if (cur) out.push(cur);
  // Full sections carry the traceback; the one-line summary is used only when sections were turned off.
  return out.length > 0 ? out : summary;
}

const GO_FAIL = /^(\s*)--- FAIL: (\S+)/;
const GO_RUN = /^\s*=== (?:RUN|PAUSE|CONT|NAME)\s+(\S+)/;
const GO_STATUS = /^\s*--- (?:FAIL|PASS|SKIP): /;
const GO_PACKAGE = /^(?:FAIL|ok)\s/;

function goBlocks(lines: string[]): Block[] {
  const out: Block[] = [];
  lines.forEach((line, i) => {
    const m = GO_FAIL.exec(line);
    if (!m) return;
    const name = m[2];
    const indent = m[1].length;
    // Non-verbose: the test's output follows its FAIL line, indented deeper.
    let body: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (GO_STATUS.test(l) || GO_RUN.test(l) || (l.trim() !== '' && indentOf(l) <= indent)) break;
      body.push(l);
    }
    // Verbose (-v): the output sits between "=== RUN name" and the next status line.
    if (!body.some((l) => l.trim())) {
      const run = lines.slice(0, i).findLastIndex((l) => GO_RUN.exec(l)?.[1] === name);
      body = [];
      for (let j = run + 1; run >= 0 && j < i && !GO_STATUS.test(lines[j]) && !GO_RUN.test(lines[j]); j++) {
        body.push(lines[j]);
      }
    }
    // A panic prints unindented right after the FAIL line.
    if (!body.some((l) => l.trim())) {
      body = [];
      for (let j = i + 1; j < lines.length && !GO_STATUS.test(lines[j]) && !GO_RUN.test(lines[j])
        && !GO_PACKAGE.test(lines[j]); j++) body.push(lines[j]);
    }
    out.push({ testName: name, lines: body, header: line, fallbackClass: 'assertion' });
  });
  // A parent test fails only because a subtest did; the subtest carries the message.
  return out.filter((b) => b.lines.some((l) => l.trim())
    || !out.some((o) => o.testName?.startsWith(`${b.testName}/`)));
}

const MOCHA_FAILING = /^\s*\d+ failing\b/;
const MOCHA_ITEM = /^\s*(\d+)\) (.+)$/;
// Mocha wraps a title over several lines (suite, then test) and ends it with ":".
const MOCHA_TITLE_LINES = 6;

function mochaBlocks(lines: string[]): Block[] {
  const startAt = lines.findIndex((l) => MOCHA_FAILING.test(l));
  if (startAt < 0) return [];
  const out: Block[] = [];
  let cur: Block | null = null;
  for (let i = startAt + 1; i < lines.length; i++) {
    const m = MOCHA_ITEM.exec(lines[i]);
    if (m && Number(m[1]) === out.length + (cur ? 1 : 0) + 1) {
      if (cur) out.push(cur);
      const header = lines[i];
      const parts = [m[2].trim()];
      while (!parts[parts.length - 1].endsWith(':') && parts.length < MOCHA_TITLE_LINES && i + 1 < lines.length
        && lines[i + 1].trim() !== '') parts.push(lines[++i].trim());
      const testName = parts.join(' › ').replace(/:$/, '');
      cur = { testName, lines: [], header };
    } else if (cur) {
      cur.lines.push(lines[i]);
    }
  }
  if (cur) out.push(cur);
  return out;
}

const RUNNERS = [jestBlocks, pytestBlocks, goBlocks, mochaBlocks];

// ---- one block to one failure ----

function cutLine(text: string): string {
  const chars = Array.from(text);
  return chars.length <= ERROR_LINE_MAX ? text : chars.slice(0, ERROR_LINE_MAX).join('');
}

function isFocused(block: Block): boolean {
  const { focus } = block;
  return focus !== undefined && block.lines.some((l) => focus.test(l));
}

/** The first line matching the most specific pattern (lowest PATTERNS index). */
function bestLine(block: Block): { index: number; patternClass: PatternClass } | null {
  const focused = isFocused(block);
  let best: { index: number; patternClass: PatternClass } | null = null;
  let bestRank = Infinity;
  for (let i = 0; i < block.lines.length; i++) {
    const line = block.lines[i];
    if (focused && !block.focus?.test(line)) continue;
    const rank = classifyIndex(line);
    if (rank < 0 || rank >= bestRank) continue;
    const patternClass = PATTERNS[rank].patternClass;
    if (EXIT_LINE.test(line) && !EXIT_CLASSES.has(patternClass)) continue;
    best = { index: i, patternClass };
    bestRank = rank;
  }
  return best;
}

function fallbackLine(block: Block): number {
  const { lines } = block;
  if (isFocused(block)) return lines.findIndex((l) => block.focus?.test(l));
  if (!block.runLevel) return lines.findIndex((l) => l.trim() !== '');
  const exitAt = lines.findIndex((l) => EXIT_LINE.test(l));
  const end = exitAt < 0 ? lines.length : exitAt;
  for (let i = end - 1; i >= 0; i--) if (lines[i].trim() && !NOISE_LINE.test(lines[i])) return i;
  return lines.findLastIndex((l) => l.trim() !== '');
}

function excerptOf(lines: string[], start: number): string {
  let out = '';
  for (const line of lines.slice(Math.max(0, start))) {
    const next = out ? `${out}\n${line}` : line;
    if (Buffer.byteLength(next, 'utf8') > EXCERPT_MAX_BYTES) return out.trim() || headBytes(line, EXCERPT_MAX_BYTES);
    out = next;
  }
  return out.trim();
}

function failureOf(block: Block): ExtractedFailure | null {
  const hit = bestLine(block);
  const index = hit ? hit.index : fallbackLine(block);
  let raw = index >= 0 ? block.lines[index] : (block.header ?? '');
  if (block.focus && isFocused(block)) raw = raw.replace(block.focus, '');
  const errorLine = cutLine(normalize(raw));
  if (!errorLine) return null;
  const frames = index >= 0 ? framesAfter(block.lines, index) : [];
  const before = hit ? EXCERPT_BEFORE_MATCH : EXCERPT_BEFORE_FALLBACK;
  return {
    testName: block.testName,
    errorLine,
    patternClass: hit ? hit.patternClass : (block.fallbackClass ?? 'other'),
    frames,
    excerpt: index >= 0 ? excerptOf(block.lines, index - before) : '',
    signatureHash: signatureOf(errorLine, frames),
  };
}

function junitBlocks(xml: string): Block[] {
  return parseJunit(xml).map((f) => {
    // Entities are decoded only now, so redact again: "password=&quot;x&quot;" hid its value from the first pass.
    const message = redact(f.message);
    const body = redact(f.body);
    const text = !body ? message : !message || body.includes(message.trim()) ? body : `${message}\n${body}`;
    return { testName: f.testName || null, lines: cleanLines(text) };
  });
}

function emptyLogFailure(): ExtractedFailure {
  return {
    testName: null,
    errorLine: EMPTY_LOG_ERROR_LINE,
    patternClass: 'other',
    frames: [],
    excerpt: '',
    signatureHash: signatureOf(EMPTY_LOG_ERROR_LINE, []),
  };
}

export function extractFailures(p: IngestPayload): ExtractedFailure[] {
  if (p.status === 'passed') return [];
  const log = tailBytes(redact(p.logTail ?? ''), LOG_TAIL_MAX_BYTES);
  const junit = p.junitXml ? tailBytes(redact(p.junitXml), LOG_TAIL_MAX_BYTES) : '';

  let blocks = junit ? junitBlocks(junit) : [];
  if (blocks.length === 0 && log.trim()) {
    const lines = cleanLines(log);
    for (const runner of RUNNERS) {
      blocks = runner(lines);
      if (blocks.length > 0) break;
    }
    if (blocks.length === 0) blocks = [{ testName: null, lines, runLevel: true }];
  }

  const byKey = new Map<string, ExtractedFailure>();
  for (const block of blocks) {
    const f = failureOf(block);
    if (!f) continue;
    // Test names are never empty (JUnit maps "" to null), so null and "" cannot collide in the key.
    const key = `${f.signatureHash}\u0000${f.testName ?? ''}`;
    if (!byKey.has(key)) byKey.set(key, f);
  }
  if (byKey.size === 0) return [emptyLogFailure()];

  return [...byKey.values()].sort((a, b) => cmp(a.signatureHash, b.signatureHash)
    || cmp(a.testName ?? '', b.testName ?? ''));
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
