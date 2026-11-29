// RulesOnlyCauseAI (design 5): the no-AI mode, the eval baseline, and the fallback for every failed AI answer.
// Lead-owned seam: the pipeline (WP-E5) and the Claude adapter (WP-F4) both build on it.
import type { CauseAI, CauseKind, CauseSummary } from '../contracts';

/** Design 5: the error line in a rules title is cut to 60 characters so the title stays under the 80 cap. */
export const RULES_TITLE_ERROR_MAX = 60;
export const RULES_ONLY_REASON = 'Rules only';

/** "`tsc: command not found` in 5 repos". The backticks are literal so the UI and Jira readers see code. */
export function rulesTitle(c: Pick<CauseSummary, 'errorLine'> & { repoCount: number }): string {
  const line = c.errorLine.trim().replace(/\s+/g, ' ').replace(/`/g, "'");
  const cut = line.length > RULES_TITLE_ERROR_MAX ? `${line.slice(0, RULES_TITLE_ERROR_MAX - 1).trimEnd()}…` : line;
  const repos = c.repoCount === 1 ? '1 repo' : `${c.repoCount} repos`;
  return `\`${cut}\` in ${repos}`;
}

export function rulesOnlyCauseAi(): CauseAI {
  return {
    async sameCause() {
      return { same: false, reason: RULES_ONLY_REASON, source: 'rules' };
    },
    async nameCause(c: CauseSummary & { kind: CauseKind; repoCount: number }) {
      return { title: rulesTitle(c), source: 'rules' };
    },
  };
}
