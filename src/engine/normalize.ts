// Normalization (design 4.1 step 2): remove everything that differs between two runs of the same failure
// (colors, clocks, durations, ids, ports, temp dirs, checkout roots, line numbers) so they hash alike.
import { HEX_MIN_LEN } from './constants';

interface Rule { source: string; flags: string; to: string }

const ESC = '\\u001b';
const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';
// Path characters: stop at whitespace, quotes, brackets and ":" so a following ":12:5" or ": message" survives.
const PATH_CHARS = '[^\\s:\'"()\\[\\],]*';
// Source file extensions whose ":line" is dropped. A list (not any extension) so "host.org:443" stays a port.
const SOURCE_EXT = '(?:[cm]?[jt]sx?|py|go|java|kt|rb|rs|cs|c|cc|cpp|h|hpp|php|swift|scala|vue|svelte|sh)';

// Order matters: ANSI first (it splits tokens), paths before ids (temp dirs contain hex and uuids),
// timestamps before line:col (a clock looks like "10:00:01"), ip before port.
const RULES: readonly Rule[] = [
  { source: `${ESC}\\[[0-9;?]*[ -/]*[@-~]`, flags: 'g', to: '' },
  { source: `${ESC}\\][^\\u0007]*(?:\\u0007|${ESC}\\\\)`, flags: 'g', to: '' },
  // Temp paths: GitHub runner temp, macOS per-user temp, /tmp, Windows user and runner temp.
  { source: `/home/runner/work/_temp/${PATH_CHARS}`, flags: 'g', to: '<tmp>' },
  { source: `(?:/private)?/var/folders/${PATH_CHARS}`, flags: 'g', to: '<tmp>' },
  { source: `(?<![\\w.])(?:/private)?/tmp/${PATH_CHARS}`, flags: 'g', to: '<tmp>' },
  { source: '\\b[A-Za-z]:\\\\(?:[^\\\\\\s:\'"]+\\\\)*?(?:Temp|_temp)\\\\[^\\s:\'"]*', flags: 'gi', to: '<tmp>' },
  // Checkout roots (GitHub Linux and Windows runners, Bitbucket) become repo-relative paths.
  { source: '/home/runner/work/[^/\\s]+/[^/\\s]+/', flags: 'g', to: '' },
  { source: '\\b[A-Za-z]:\\\\a\\\\[^\\\\\\s]+\\\\[^\\\\\\s]+\\\\', flags: 'g', to: '' },
  { source: '/opt/atlassian/pipelines/agent/build/', flags: 'g', to: '' },
  // Timestamps: ISO 8601, common log format, syslog, then any bare clock time.
  {
    source: '\\b\\d{4}-\\d{2}-\\d{2}[T ]\\d{2}:\\d{2}(?::\\d{2}(?:[.,]\\d+)?)?(?:Z|[+-]\\d{2}:?\\d{2})?',
    flags: 'g',
    to: '<time>',
  },
  { source: `\\b\\d{2}/${MONTH}/\\d{4}:\\d{2}:\\d{2}:\\d{2}(?: [+-]\\d{4})?`, flags: 'g', to: '<time>' },
  { source: `\\b${MONTH} +\\d{1,2}(?:,? \\d{4})? \\d{2}:\\d{2}:\\d{2}`, flags: 'g', to: '<time>' },
  { source: '\\b\\d{1,2}:\\d{2}:\\d{2}(?:[.,]\\d+)?(?: ?[AP]M)?\\b', flags: 'g', to: '<time>' },
  { source: '\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b', flags: 'gi', to: '<uuid>' },
  { source: '\\b0x[0-9a-f]+\\b', flags: 'gi', to: '<addr>' },
  { source: '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b', flags: 'g', to: '<ip>' },
  // Durations: "in 3.21s", "(52 ms)", "Timeout of 2000ms", "took 1.5 seconds".
  {
    source: '\\b\\d+(?:\\.\\d+)?\\s?(?:ms|s|sec|secs|seconds?|m|mins?|minutes?|h|hours?|us|µs|ns)\\b',
    flags: 'g',
    to: '<dur>',
  },
  // Hex runs need a digit, so 7-letter words made of a-f ("defaced") stay words.
  { source: `\\b(?=[0-9a-f]*\\d)[0-9a-f]{${HEX_MIN_LEN},}\\b`, flags: 'gi', to: '<hex>' },
  // Line and column numbers: tsc "a.ts(3,5)", "file.ext:12:5" and "file.ext:12", then any other ":12:5".
  { source: `(\\.${SOURCE_EXT})\\(\\d+,\\d+\\)`, flags: 'g', to: '$1' },
  { source: `(\\.${SOURCE_EXT}):\\d+(?::\\d+)?\\b`, flags: 'g', to: '$1' },
  { source: ':\\d+:\\d+\\b', flags: 'g', to: '' },
  { source: ':\\d{2,5}\\b', flags: 'g', to: ':<port>' },
  { source: '\\s+', flags: 'g', to: ' ' },
];

const COMPILED = RULES.map((r) => ({ re: new RegExp(r.source, r.flags), to: r.to }));
const ANSI = [COMPILED[0], COMPILED[1]];

export function normalize(text: string): string {
  let out = text;
  for (const { re, to } of COMPILED) out = out.replace(re, to);
  return out.trim();
}

// The shell's own prefix on an error it reports: "sh: 1: ", "/bin/sh: line 3: ", "scripts/build.sh: line 6: ",
// "<tmp>: line 1: " (a runner's temp script, after normalize). Which shell ran the step, and from which line,
// says nothing about the cause, so "tsc: command not found" signs alike whichever shell or script ran it.
const SHELL = '(?:[^\\s:]*/)?(?:sh|bash|dash|zsh|ksh)';
const SHELL_PREFIX = new RegExp(
  `^(?:<time> )?(?:<tmp>|${SHELL}|[^\\s:]+\\.(?:sh|bash))(?:\\[\\d+\\])?: (?:line )?\\d+: (?=\\S)`,
);
// bash run by hand has no line number ("bash: tsc: command not found"); stripped only before a missing command.
const BARE_SHELL_PREFIX = new RegExp(`^(?:<time> )?${SHELL}: (?=[^\\s:]+: (?:command )?not found$)`);
// dash says "tsc: not found" where bash says "tsc: command not found"; one cause, one wording.
const DASH_NOT_FOUND = /^([^\s:]+): not found$/;

/** Drops the shell's prefix from a normalized error line, so one missing tool is one signature (design 4.1). */
export function stripShellPrefix(line: string): string {
  const rest = line.replace(SHELL_PREFIX, '').replace(BARE_SHELL_PREFIX, '');
  if (rest === line) return line;
  return rest.replace(DASH_NOT_FOUND, '$1: command not found');
}

/** Removes color and cursor codes only; extract matches patterns on these lines and keeps them for excerpts. */
export function stripAnsi(text: string): string {
  let out = text;
  for (const { re, to } of ANSI) out = out.replace(re, to);
  return out;
}
