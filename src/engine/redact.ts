// Redaction (design 4.1 step 1). Runs before anything is stored, normalized or sent to AI.
// Rules are plain data so rules_hash can hash them. Kept prefixes (key names, "Bearer ", "https://") sit in
// lookbehinds, so every match is replaced by the same literal and a redacted log still reads naturally.

export const REDACTED = '[redacted]';

export const REDACTION_RULES: readonly { id: string; source: string; flags: string }[] = [
  // Whole PEM private key blocks; an unterminated block (cut by the tail) is redacted to the end of the text.
  {
    id: 'pem-private-key',
    source: '-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\\s\\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)',
    flags: 'g',
  },
  // JWTs: base64url JSON header ("eyJ"), payload and optional signature.
  { id: 'jwt', source: '\\beyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]*', flags: 'g' },
  // user:password in any URL scheme: https://[redacted]@host.
  { id: 'url-credentials', source: '(?<=\\b[a-z][a-z0-9+.-]*://)[^\\s/@:]+:[^\\s/@]+(?=@)', flags: 'gi' },
  // Authorization headers keep the header name: "Authorization: [redacted]".
  {
    id: 'authorization-header',
    source: '(?<=\\b(?:Proxy-)?Authorization["\']?\\s*[:=]\\s*["\']?)[^\\s"\'](?:[^\\r\\n"\']*[^\\s"\'])?',
    flags: 'gi',
  },
  { id: 'bearer', source: '(?<=\\b[Bb]earer\\s+)[A-Za-z0-9._~+/-]{8,}=*', flags: 'g' },
  { id: 'aws-access-key', source: '\\b(?:AKIA|ASIA)[0-9A-Z]{16}\\b', flags: 'g' },
  { id: 'github-token', source: '\\bgh[pousr]_[A-Za-z0-9]{36,}\\b', flags: 'g' },
  { id: 'github-fine-grained-token', source: '\\bgithub_pat_[A-Za-z0-9_]{22,}', flags: 'g' },
  { id: 'slack-token', source: '\\bxox[abposr]-[A-Za-z0-9-]{10,}', flags: 'g' },
  { id: 'npm-token', source: '\\bnpm_[A-Za-z0-9]{36}\\b', flags: 'g' },
  // key=value and key: value secrets keep the key: "password=[redacted]", "NPM_TOKEN: [redacted]".
  // A quoted value is redacted whole, quotes included. An unquoted one may not start with "=", so
  // comparisons like `password == x` are left alone.
  {
    id: 'secret-assignment',
    source: '(?<=\\b[\\w-]*(?:password|passwd|pwd|token|secret|api[_-]?key|access[_-]?key)["\']?\\s*[=:]\\s*)'
      + '(?:"[^"\\r\\n]*"|\'[^\'\\r\\n]*\'|[^\\s"\'&,;=][^\\s"\'&,;]*)',
    flags: 'gi',
  },
];

const COMPILED = REDACTION_RULES.map((r) => new RegExp(r.source, r.flags));

export function redact(text: string): string {
  let out = text;
  for (const re of COMPILED) out = out.replace(re, REDACTED);
  return out;
}
