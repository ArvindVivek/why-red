import { describe, expect, it } from 'vitest';
import type { CauseSummary } from '../../src/contracts';
import { rulesOnlyCauseAi, rulesTitle, RULES_TITLE_ERROR_MAX } from '../../src/ai/rulesOnlyCauseAi';

const summary: CauseSummary = { errorLine: 'tsc: command not found', frames: [], excerpts: [], patternClass: 'missing_tool' };

describe('rulesOnlyCauseAi', () => {
  it('never joins a pair', async () => {
    expect(await rulesOnlyCauseAi().sameCause(summary, summary)).toEqual({ same: false, reason: 'Rules only', source: 'rules' });
  });

  it('names a cause with the design 5 template', async () => {
    const named = await rulesOnlyCauseAi().nameCause({ ...summary, kind: 'environment_change', repoCount: 5 });
    expect(named).toEqual({ title: '`tsc: command not found` in 5 repos', source: 'rules' });
  });

  it('says "1 repo" for one repo', () => {
    expect(rulesTitle({ errorLine: 'boom', repoCount: 1 })).toBe('`boom` in 1 repo');
  });

  it('cuts the error line to 60 characters and stays within the 80-character title cap', () => {
    const title = rulesTitle({ errorLine: `AssertionError: ${'x'.repeat(200)}`, repoCount: 12 });
    const inner = title.slice(1, title.indexOf('` in'));
    expect(inner.length).toBe(RULES_TITLE_ERROR_MAX);
    expect(inner.endsWith('…')).toBe(true);
    expect(title.length).toBeLessThanOrEqual(80);
  });

  it('keeps the title on one line with no stray backticks', () => {
    expect(rulesTitle({ errorLine: 'a\n  `b`\tc', repoCount: 2 })).toBe("`a 'b' c` in 2 repos");
  });
});
