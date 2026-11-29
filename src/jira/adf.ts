// Plain text to Atlassian Document Format (ADF). The engine writes plain text (issue descriptions, comments);
// this is the only place that turns it into Jira's rich format. Text is only ever emitted as ADF text nodes,
// never as markup, so a "<script>" in a log line stays literal text.
//
// Supported, and nothing else:
//   - blank line          -> new paragraph
//   - single newline      -> hard break inside a paragraph
//   - "- " at line start  -> bullet list (one item per line)
//   - ``` fenced block    -> code block (blank lines inside are kept)
//   - `code`              -> text with the code mark
//   - https://...         -> text with a link mark

export interface AdfMark { type: 'code' | 'link'; attrs?: { href: string } }
export type AdfInline =
  | { type: 'text'; text: string; marks?: AdfMark[] }
  | { type: 'hardBreak' };
export type AdfBlock =
  | { type: 'paragraph'; content: AdfInline[] }
  | { type: 'bulletList'; content: { type: 'listItem'; content: { type: 'paragraph'; content: AdfInline[] }[] }[] }
  | { type: 'codeBlock'; content?: { type: 'text'; text: string }[] };
export interface AdfDoc { type: 'doc'; version: 1; content: AdfBlock[] }

const FENCE = '```';
const BULLET = /^- (.*)$/;
// Inline code first, so a URL inside backticks stays code and is not turned into a link.
const INLINE = /`([^`\n]+)`|(https:\/\/[^\s<>`]+)/g;
const TRAILING_PUNCTUATION = /[.,;:!?'"]+$/;

/** Drops sentence punctuation after a URL, and a ")" that has no "(" inside the URL. */
function trimUrl(raw: string): { url: string; rest: string } {
  let url = raw;
  for (;;) {
    const stripped = url.replace(TRAILING_PUNCTUATION, '');
    const closeIsExtra = stripped.endsWith(')') && count(stripped, ')') > count(stripped, '(');
    const next = closeIsExtra ? stripped.slice(0, -1) : stripped;
    if (next === url) break;
    url = next;
  }
  return { url, rest: raw.slice(url.length) };
}

function count(text: string, ch: string): number {
  return text.split(ch).length - 1;
}

function inline(text: string): AdfInline[] {
  const out: AdfInline[] = [];
  // Unmarked text is buffered so that neighbors (such as a URL's trailing "),") become one text node.
  let buf = '';
  const marked = (node: AdfInline): void => {
    if (buf !== '') out.push({ type: 'text', text: buf });
    buf = '';
    out.push(node);
  };
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    buf += text.slice(last, m.index);
    last = m.index + m[0].length;
    if (m[1] !== undefined) {
      marked({ type: 'text', text: m[1], marks: [{ type: 'code' }] });
    } else {
      const { url, rest } = trimUrl(m[2]);
      marked({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] });
      buf = rest;
    }
  }
  buf += text.slice(last);
  if (buf !== '') out.push({ type: 'text', text: buf });
  return out;
}

function paragraph(lines: string[]): AdfBlock {
  const content: AdfInline[] = [];
  lines.forEach((line, i) => {
    if (i > 0) content.push({ type: 'hardBreak' });
    content.push(...inline(line));
  });
  return { type: 'paragraph', content };
}

export function toAdf(plainText: string): AdfDoc {
  const lines = plainText.replace(/\r\n?/g, '\n').split('\n');
  const content: AdfBlock[] = [];
  let para: string[] = [];
  let list: string[] = [];

  const flushPara = (): void => {
    if (para.length > 0) content.push(paragraph(para));
    para = [];
  };
  const flushList = (): void => {
    if (list.length > 0) {
      content.push({
        type: 'bulletList',
        content: list.map((item) => ({ type: 'listItem', content: [{ type: 'paragraph', content: inline(item) }] })),
      });
    }
    list = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trimStart().startsWith(FENCE)) {
      flushPara();
      flushList();
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trimStart().startsWith(FENCE)) { body.push(lines[i]); i += 1; }
      const text = body.join('\n');
      content.push(text === '' ? { type: 'codeBlock' } : { type: 'codeBlock', content: [{ type: 'text', text }] });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) {
      flushPara();
      list.push(bullet[1]);
    } else if (line.trim() === '') {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();

  // ADF requires at least one block, so empty input becomes one empty paragraph.
  if (content.length === 0) content.push({ type: 'paragraph', content: [] });
  return { type: 'doc', version: 1, content };
}
