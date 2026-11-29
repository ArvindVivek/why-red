import { describe, it, expect } from 'vitest';
import { toAdf } from '../../src/jira/adf';

const doc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });
const p = (...content: unknown[]) => ({ type: 'paragraph', content });
const t = (text: string, marks?: unknown[]) => (marks ? { type: 'text', text, marks } : { type: 'text', text });

describe('toAdf', () => {
  it('turns blank lines into paragraphs', () => {
    expect(toAdf('one\n\ntwo')).toEqual(doc(p(t('one')), p(t('two'))));
  });

  it('keeps a single newline as a hard break inside the paragraph', () => {
    expect(toAdf('a\nb')).toEqual(doc(p(t('a'), { type: 'hardBreak' }, t('b'))));
  });

  it('turns "- " lines into one bullet list, one item per line', () => {
    expect(toAdf('- first\n- second')).toEqual(doc({
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [p(t('first'))] },
        { type: 'listItem', content: [p(t('second'))] },
      ],
    }));
  });

  it('ends a list at the first non-bullet line, and starts one right after a paragraph line', () => {
    expect(toAdf('Runs:\n- a\nafter')).toEqual(doc(
      p(t('Runs:')),
      { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('a'))] }] },
      p(t('after')),
    ));
  });

  it('marks backticked text as inline code', () => {
    expect(toAdf('Error: `ENOENT x` now')).toEqual(doc(p(t('Error: '), t('ENOENT x', [{ type: 'code' }]), t(' now'))));
  });

  it('marks a bare https URL as a link', () => {
    expect(toAdf('see https://ci.example/run/1 ok')).toEqual(doc(p(
      t('see '), t('https://ci.example/run/1', [{ type: 'link', attrs: { href: 'https://ci.example/run/1' } }]), t(' ok'),
    )));
  });

  it('leaves sentence punctuation and an unmatched ")" outside the link', () => {
    const link = (u: string) => t(u, [{ type: 'link', attrs: { href: u } }]);
    expect(toAdf('(see https://a.example/x), then https://b.example/y.')).toEqual(
      doc(p(t('(see '), link('https://a.example/x'), t('), then '), link('https://b.example/y'), t('.'))),
    );
  });

  it('keeps a ")" that closes a "(" inside the URL', () => {
    const u = 'https://en.example/wiki/Foo_(bar)';
    expect(toAdf(u)).toEqual(doc(p(t(u, [{ type: 'link', attrs: { href: u } }]))));
  });

  it('does not link a URL inside backticks, and ignores http:// URLs', () => {
    expect(toAdf('`https://a.example` http://b.example')).toEqual(
      doc(p(t('https://a.example', [{ type: 'code' }]), t(' http://b.example'))),
    );
  });

  it('turns a fenced block into a code block, keeping blank lines inside', () => {
    expect(toAdf('before\n\n```\nline 1\n\nline 3\n```\n\nafter')).toEqual(doc(
      p(t('before')), { type: 'codeBlock', content: [t('line 1\n\nline 3')] }, p(t('after')),
    ));
  });

  it('never emits HTML: markup stays literal text', () => {
    expect(toAdf('<b>x</b> <script>alert(1)</script>')).toEqual(doc(p(t('<b>x</b> <script>alert(1)</script>'))));
  });

  it('gives empty input one empty paragraph, and handles CRLF', () => {
    expect(toAdf('')).toEqual(doc(p()));
    expect(toAdf('a\r\n\r\nb')).toEqual(doc(p(t('a')), p(t('b'))));
  });

  it('leaves an unclosed backtick as plain text', () => {
    expect(toAdf('a ` b')).toEqual(doc(p(t('a ` b'))));
  });

  it('converts a full issue description: bullets, code block and link, exactly', () => {
    const text = [
      'Broke on main. A commit on main started this, and every run since fails.',
      '',
      'Example runs:',
      '- run 4430 (shop-api, main): https://ci.example/run/4430',
      '- run 4431 (shop-api, main): https://ci.example/run/4431',
      '',
      '```',
      'Error: Cannot find module `left-pad`',
      '```',
      '',
      'Filed by Same Cause because: main failed 2 times in a row.',
    ].join('\n');
    const link = (u: string) => t(u, [{ type: 'link', attrs: { href: u } }]);
    expect(toAdf(text)).toEqual(doc(
      p(t('Broke on main. A commit on main started this, and every run since fails.')),
      p(t('Example runs:')),
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [p(t('run 4430 (shop-api, main): '), link('https://ci.example/run/4430'))] },
          { type: 'listItem', content: [p(t('run 4431 (shop-api, main): '), link('https://ci.example/run/4431'))] },
        ],
      },
      { type: 'codeBlock', content: [t('Error: Cannot find module `left-pad`')] },
      p(t('Filed by Same Cause because: main failed 2 times in a row.')),
    ));
  });
});
