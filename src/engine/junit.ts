// Tolerant JUnit XML reader: no dependencies, survives a tail cut at 64 KB and the dialects of Jest, pytest,
// Go (go-junit-report), Maven and mocha. Only failed and errored test cases are returned.
// Every returned field is redacted after decoding: entities can hide a secret from a pass over the raw XML
// ("password=&quot;x&quot;", "&#103;hp_..."), and the test name is stored just like the message.
import { redact } from './redact';

const TESTCASE = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)(?:<\/testcase>|(?=<testcase\b)|$))/g;
const PROBLEM = /<(failure|error)\b([^>]*?)(?:\/>|>([\s\S]*?)(?:<\/\1>|$))/;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const CDATA = /<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)/g;
const ENTITY = /&(?:#(\d+)|#x([0-9a-fA-F]+)|(lt|gt|amp|quot|apos));/g;
const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(ENTITY, (whole, dec: string | undefined, hex: string | undefined, name: string | undefined) => {
    if (name) return NAMED[name];
    const code = dec !== undefined ? Number(dec) : parseInt(hex ?? '', 16);
    return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function attrs(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of text.matchAll(ATTR)) out[m[1]] = decode(m[2] ?? m[3] ?? '');
  return out;
}

/** Element text: CDATA sections are literal, everything else is entity-decoded with tags dropped. */
function textOf(inner: string): string {
  let out = '';
  let last = 0;
  for (const m of inner.matchAll(CDATA)) {
    out += decode(inner.slice(last, m.index).replace(/<[^>]*>/g, '')) + m[1];
    last = m.index + m[0].length;
  }
  return (out + decode(inner.slice(last).replace(/<[^>]*>/g, ''))).trim();
}

export function parseJunit(xml: string): { testName: string; message: string; body: string }[] {
  const out: { testName: string; message: string; body: string }[] = [];
  for (const tc of xml.matchAll(TESTCASE)) {
    const problem = PROBLEM.exec(tc[2] ?? '');
    if (!problem) continue;
    const a = attrs(tc[1]);
    const name = a.name ?? '';
    const cls = a.classname ?? '';
    // Jest's junit reporter repeats the suite in both attributes; do not print it twice.
    const testName = !cls || name.includes(cls) ? name : name ? `${cls}.${name}` : cls;
    const p = attrs(problem[2]);
    out.push({
      testName: redact(testName),
      message: redact(p.message ?? p.type ?? ''),
      body: redact(textOf(problem[3] ?? '')),
    });
  }
  return out;
}
