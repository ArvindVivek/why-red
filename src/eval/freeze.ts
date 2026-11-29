// `npm run freeze` (design 8, lead only, Dec 6): pin the rules before any Week B log exists. It writes
// seed/FROZEN.json with the current rules_hash and the Week A truth file's hash; test/frozen.test.ts then fails if
// a Week B result was scored with different rules. It refuses to overwrite an existing freeze without --force.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rulesHash } from '../engine/rulesHash';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const frozenPath = join(REPO_ROOT, 'seed', 'FROZEN.json');
const truthPath = join(REPO_ROOT, 'seed', 'weekA.truth.json');

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!existsSync(truthPath)) fail(`The Week A truth file is missing: ${truthPath}. Freeze after Week A is built.`);
if (existsSync(frozenPath) && !process.argv.includes('--force')) {
  fail(`The rules are already frozen in ${frozenPath}. Pass --force only for a documented crash fix.`);
}
const frozen = {
  rulesHash: rulesHash(),
  frozenAt: new Date().toISOString(),
  weekATruthSha256: createHash('sha256').update(readFileSync(truthPath)).digest('hex'),
};
writeFileSync(frozenPath, `${JSON.stringify(frozen, null, 2)}\n`);
console.log(`Frozen: rules_hash ${frozen.rulesHash} at ${frozen.frozenAt}. Wrote ${frozenPath}`);
