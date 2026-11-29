// Jira work item key from the branch (preferred: it names the work) or else the PR title.
const KEY = /[A-Z][A-Z0-9]+-\d+/g;

/**
 * Words before a dash and a number that name an encoding, hash, cipher or standard, not a Jira project: "UTF-8",
 * "ISO-8859-1", "SHA-256", "CVE-2024-1234". Branch names and PR titles carry them often ("fix/utf-8" is common), and
 * a Jira project with one of these keys is rare, so skipping them costs far less than a wrong work item.
 */
const NOT_PROJECT_KEYS: ReadonlySet<string> = new Set([
  'UTF', 'UCS', 'ISO', 'SHA', 'MD', 'CRC', 'CVE', 'CWE', 'AES', 'RSA', 'DES', 'RFC', 'ECMA', 'IEEE', 'PEP', 'TLS',
  'SSL', 'HTTP', 'IPV',
]);

function keyIn(text: string): string | null {
  for (const m of text.matchAll(KEY)) {
    if (!NOT_PROJECT_KEYS.has(m[0].slice(0, m[0].lastIndexOf('-')))) return m[0];
  }
  return null;
}

export function workItemKeyOf(branch: string, prTitle?: string): string | null {
  return keyIn(branch) ?? (prTitle ? keyIn(prTitle) : null);
}
