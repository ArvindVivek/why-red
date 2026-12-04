// Generates the SC3 ingest secret at run time, writes it to load/.env.local (gitignored) and sets it as an
// encrypted Forge variable through stdin, so the value is never printed, typed or passed as an argument.
// Usage: node load/set-secret.mjs <forge.sh path> <webtrigger url>
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [forgeSh, url] = process.argv.slice(2);
if (!forgeSh || !url) throw new Error('usage: node load/set-secret.mjs <forge.sh> <webtrigger url>');
const here = dirname(fileURLToPath(import.meta.url));
const appDir = dirname(here);
const secret = randomBytes(24).toString('hex');
writeFileSync(join(here, '.env.local'), `SC3_URL=${url}\nSC3_SECRET=${secret}\n`, { mode: 0o600 });
const r = spawnSync(
  forgeSh,
  [appDir, 'variables', 'set', '--environment', 'development', '--encrypt', '--read-secret-value', 'SC3_INGEST_SECRET'],
  { input: secret, encoding: 'utf8' },
);
console.log(`forge exit ${r.status}`);
console.log((r.stdout + r.stderr).split('\n').filter((l) => !l.includes(secret)).slice(-4).join('\n'));
