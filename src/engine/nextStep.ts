// Next step lines (design 4.5). Fixed templates only: the line a developer reads next to the verdict.
import type { Cause, Verdict } from '../contracts';

export interface NextStepContext { sha7: string; errorLine: string; passedSameSha: boolean }

const NO_CHANGE_NEEDED = 'No change needed in your code.';

function short(sha: string): string {
  return sha.slice(0, 7);
}

// "Follow {jiraKey}." is dropped when the cause has no issue yet, so the line never points at nothing.
function follow(jiraKey: string | null): string {
  return jiraKey ? ` Follow ${jiraKey}.` : '';
}

function possiblyYours(ctx: NextStepContext): string {
  if (ctx.passedSameSha) {
    return `Your commit ${ctx.sha7} both passed and failed, so this may fail at random. `
      + `Rerun once; if it fails again, look at ${ctx.sha7}.`;
  }
  // A failed run with no extracted failure has no error line to quote, so the line stops at the commit.
  if (!ctx.errorLine) return `Look at your commit ${ctx.sha7} first.`;
  return `Look at your commit ${ctx.sha7} first. Error: \`${ctx.errorLine}\`.`;
}

// For a verdict whose signature has no cause yet. "Not yours" without a known kind uses the `unsure` line,
// because the proof says the change is not the reason but nothing says what is.
export function nextStepWithoutCause(v: Pick<Verdict, 'verdict'>, ctx: NextStepContext): string {
  if (v.verdict === 'passing') return '';
  if (v.verdict === 'possibly_yours') return possiblyYours(ctx);
  return `This also fails without your change. ${NO_CHANGE_NEEDED}`;
}

export function nextStepFor(
  v: Pick<Verdict, 'verdict'>,
  cause: Cause,
  ctx: { sha7: string; errorLine: string; passedSameSha: boolean },
): string {
  if (v.verdict !== 'not_yours') return nextStepWithoutCause(v, ctx);
  switch (cause.kind) {
    case 'code_regression': {
      if (cause.fixedSha || cause.state === 'fixed') {
        const at = cause.fixedSha ? ` at commit ${short(cause.fixedSha)}` : '';
        return `Fixed on main${at}. Update your branch from main, then rerun.`;
      }
      const at = cause.firstBadSha ? ` at commit ${short(cause.firstBadSha)}` : '';
      return `Main broke${at}.${follow(cause.jiraKey)} ${NO_CHANGE_NEEDED}`;
    }
    case 'environment_change':
      return `The build machine changed.${follow(cause.jiraKey)} ${NO_CHANGE_NEEDED}`;
    case 'outside_outage':
      return 'An outside service is failing. Rerun later.';
    case 'recurring_flaky':
      return `This fails at random. Rerun is safe. Tracked in ${cause.jiraKey ?? 'no issue yet'}.`;
    case 'unsure':
      return nextStepWithoutCause(v, ctx);
  }
}
