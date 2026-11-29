import { describe, expect, it } from 'vitest';
import type { Cause, CauseKind } from '../../src/contracts';
import { nextStepFor, nextStepWithoutCause } from '../../src/engine/nextStep';

const NOT_YOURS = { verdict: 'not_yours' } as const;
const POSSIBLY = { verdict: 'possibly_yours' } as const;
const CTX = { sha7: '9f3e1c2', errorLine: 'TypeError: x is undefined', passedSameSha: false };

function cause(kind: CauseKind, over: Partial<Cause> = {}): Cause {
  return {
    id: 'cause-1', kind, kindEvidence: '', title: 'title', titleSource: 'rules', state: 'open', jiraKey: 'SC-12',
    firstSeenAt: '2026-11-24T09:58:00.000Z', updatedAt: '2026-11-24T09:58:00.000Z',
    firstBadSha: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', fixedSha: null, signatureHashes: ['sig'],
    joins: [{ signatureHash: 'sig', joinedBy: 'exact', reason: 'same signature' }], failureCount: 3, repoCount: 1,
    dayCount: 1, lastCommentEventAt: null, version: 1, simulated: false, ...over,
  };
}

describe('nextStepFor: not your change', () => {
  it('points at the bad commit and the issue for an open regression', () => {
    expect(nextStepFor(NOT_YOURS, cause('code_regression'), CTX))
      .toBe('Main broke at commit a1b2c3d. Follow SC-12. No change needed in your code.');
  });

  it('drops the Follow sentence for a regression with no issue yet', () => {
    expect(nextStepFor(NOT_YOURS, cause('code_regression', { jiraKey: null }), CTX))
      .toBe('Main broke at commit a1b2c3d. No change needed in your code.');
  });

  it('drops the commit when the first bad commit is unknown', () => {
    expect(nextStepFor(NOT_YOURS, cause('code_regression', { firstBadSha: null }), CTX))
      .toBe('Main broke. Follow SC-12. No change needed in your code.');
  });

  it('says to update once the regression has a fix commit', () => {
    const fixed = cause('code_regression', { fixedSha: 'c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f901234567' });
    expect(nextStepFor(NOT_YOURS, fixed, CTX))
      .toBe('Fixed on main at commit c4d5e6f. Update your branch from main, then rerun.');
  });

  it('says to update when the cause is marked fixed without a known commit', () => {
    expect(nextStepFor(NOT_YOURS, cause('code_regression', { state: 'fixed' }), CTX))
      .toBe('Fixed on main. Update your branch from main, then rerun.');
  });

  it('blames the build machine for an environment change', () => {
    expect(nextStepFor(NOT_YOURS, cause('environment_change'), CTX))
      .toBe('The build machine changed. Follow SC-12. No change needed in your code.');
    expect(nextStepFor(NOT_YOURS, cause('environment_change', { jiraKey: null }), CTX))
      .toBe('The build machine changed. No change needed in your code.');
  });

  it('says to rerun later for an outside outage', () => {
    expect(nextStepFor(NOT_YOURS, cause('outside_outage'), CTX)).toBe('An outside service is failing. Rerun later.');
  });

  it('names the tracking issue for a random failure', () => {
    expect(nextStepFor(NOT_YOURS, cause('recurring_flaky', { jiraKey: 'SC-7' }), CTX))
      .toBe('This fails at random. Rerun is safe. Tracked in SC-7.');
  });

  it('says no issue yet for an untracked random failure', () => {
    expect(nextStepFor(NOT_YOURS, cause('recurring_flaky', { jiraKey: null }), CTX))
      .toBe('This fails at random. Rerun is safe. Tracked in no issue yet.');
  });

  it('uses the plain line for an unsure cause', () => {
    expect(nextStepFor(NOT_YOURS, cause('unsure'), CTX))
      .toBe('This also fails without your change. No change needed in your code.');
  });
});

describe('nextStepFor: possibly yours and passing', () => {
  it('points at the commit and quotes the error line as code', () => {
    expect(nextStepFor(POSSIBLY, cause('environment_change'), CTX))
      .toBe('Look at your commit 9f3e1c2 first. Error: `TypeError: x is undefined`.');
  });

  it('suggests one rerun when the same commit also passed', () => {
    expect(nextStepFor(POSSIBLY, cause('code_regression'), { ...CTX, passedSameSha: true }))
      .toBe('Your commit 9f3e1c2 both passed and failed, so this may fail at random. '
        + 'Rerun once; if it fails again, look at 9f3e1c2.');
  });

  it('has no next step for a passing run', () => {
    expect(nextStepFor({ verdict: 'passing' }, cause('code_regression'), CTX)).toBe('');
  });
});

describe('nextStepWithoutCause', () => {
  it('gives the possibly-yours line without a cause', () => {
    expect(nextStepWithoutCause(POSSIBLY, CTX))
      .toBe('Look at your commit 9f3e1c2 first. Error: `TypeError: x is undefined`.');
  });

  it('stops at the commit when there is no error line', () => {
    expect(nextStepWithoutCause(POSSIBLY, { ...CTX, errorLine: '' })).toBe('Look at your commit 9f3e1c2 first.');
  });

  it('gives the plain not-yours line without a cause', () => {
    expect(nextStepWithoutCause(NOT_YOURS, CTX))
      .toBe('This also fails without your change. No change needed in your code.');
  });
});
