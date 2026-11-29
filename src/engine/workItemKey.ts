// Jira work item key from the branch (preferred: it names the work) or else the PR title.
const KEY = /[A-Z][A-Z0-9]+-\d+/;

export function workItemKeyOf(branch: string, prTitle?: string): string | null {
  return KEY.exec(branch)?.[0] ?? (prTitle ? KEY.exec(prTitle)?.[0] : undefined) ?? null;
}
