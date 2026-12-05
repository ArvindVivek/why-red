// The "unit" job of a ts-shop-style repo: two test projects run in parallel, each with its own server.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const worker = path.join(path.dirname(fileURLToPath(import.meta.url)), 'worker.mjs');
const suites = [
  ['orders', 'src/orders/orders.test.ts'],
  ['webhooks', 'src/webhooks/webhooks.test.ts'],
];

console.log(`==> jest --projects orders webhooks --maxWorkers=2`);
const results = await Promise.all(suites.map(([name, file]) => new Promise((resolve) => {
  console.log(` RUNS  ${file}`);
  const child = spawn(process.execPath, [worker, name], { stdio: 'inherit' });
  child.on('exit', (code) => resolve({ file, code }));
})));

let failed = 0;
for (const { file, code } of results) {
  console.log(`${code === 0 ? ' PASS ' : ' FAIL '} ${file}`);
  if (code !== 0) failed += 1;
}
console.log(`\nTest Suites: ${failed} failed, ${results.length - failed} passed, ${results.length} total`);
process.exit(failed ? 1 : 0);
