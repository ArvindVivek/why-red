// Stack frames (design 4.2): the first FRAMES_MAX frames after the error line, as "fn (path)" with no line
// numbers, so a moved line or a different checkout keeps the same signature. Library frames are skipped:
// they repeat across unrelated failures and change with every dependency bump.
import { FRAMES_MAX } from './constants';
import { normalize } from './normalize';

// Frames sit right under the error line (Jest prints a short code frame first); 40 lines covers that
// without letting an unrelated stack further down the log leak into this failure.
const SCAN_LINES = 40;

const JS = /^\s*at (?:async )?(?:(.+?) \((.+)\)|(\S+))\s*$/;
const JAVA = /^\s*at ([\w$.<>]+)\(([^)]*)\)\s*$/;
const PYTHON = /^\s*File "(.+?)", line \d+(?:, in (.+?))?\s*$/;
const PYTEST_LOCATION = /^(\S+\.py):\d+: (?:in (\S+)|[A-Z]\w*)\s*$/;
const GO = /^\s*(\S+\.go):\d+(?: \+0x[0-9a-f]+)?\s*$/;
const GO_FUNC = /^\s*(\S+?)\(.*\)\s*$/;
const SKIP = /node_modules|^node:|^internal\/|\/usr\/local\/go\/src\/|^<anonymous>$|^native$/;

function frame(path: string, fn: string | undefined): string | null {
  const p = normalize(path.replace(/^file:\/\//, '')).replace(/(?::\d+)+$/, '');
  if (!p || SKIP.test(p)) return null;
  const f = fn ? normalize(fn) : '';
  return f ? `${f} (${p})` : p;
}

function parse(lines: string[], i: number): string | null | undefined {
  const line = lines[i];
  let m = JAVA.exec(line);
  if (m) return frame(m[2], m[1]);
  m = JS.exec(line);
  if (m) return m[2] !== undefined ? frame(m[2], m[1]) : frame(m[3], undefined);
  m = PYTHON.exec(line);
  if (m) return frame(m[1], m[2]);
  m = PYTEST_LOCATION.exec(line);
  if (m) return frame(m[1], m[2]);
  m = GO.exec(line);
  if (m) {
    const fn = i > 0 ? GO_FUNC.exec(lines[i - 1]) : null;
    return frame(m[1], fn ? fn[1] : undefined);
  }
  return undefined; // not a frame line
}

export function framesAfter(lines: string[], errorIndex: number): string[] {
  const out: string[] = [];
  const end = Math.min(lines.length, errorIndex + 1 + SCAN_LINES);
  for (let i = errorIndex + 1; i < end && out.length < FRAMES_MAX; i++) {
    const f = parse(lines, i);
    if (f) out.push(f);
  }
  if (out.length > 0) return out;
  // Python prints its traceback above the error ("Traceback ... File ... ValueError: x"): take the innermost
  // frames, nearest the error first, to match the JS order.
  for (let i = errorIndex - 1; i >= 0 && errorIndex - i <= SCAN_LINES && out.length < FRAMES_MAX; i--) {
    if (!PYTHON.test(lines[i])) continue;
    const f = parse(lines, i);
    if (f) out.push(f);
  }
  return out;
}
