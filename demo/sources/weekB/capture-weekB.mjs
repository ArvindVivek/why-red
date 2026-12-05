#!/usr/bin/env node
// Captures the real logs for Week B (the hold-out week) by running small sample jobs in Docker.
//
//   node demo/sources/weekB/capture-weekB.mjs --plan        what is still missing for demo/raw/weekB/schedule.json
//   node demo/sources/weekB/capture-weekB.mjs [--par 3]     capture whatever is missing (safe to re-run)
//
// It reads the timeline, counts the failed runs per (true cause, job) and the passing runs per
// (job, script), and runs each missing one as a real container:
//   py314-pin       pip install of a pinned package on python:3.14-slim (no wheel, build fails)
//   port-collision  two parallel Node test servers bind the same port (real EADDRINUSE)
//   dns-dead-host   npm / pip / Node fetch against a host name that never resolves (.invalid)
//   oom-kill        a Python job loads fixtures in a container with a small --memory limit (exit 137)
//   go-regression   `go test` on go-tools with the SHOP-168 branch's change applied (--- FAIL: lines)
// Output matches demo/capture/capture.mjs: demo/raw/weekB/<cause>/<n>.log + <n>.meta.json, and
// demo/raw/weekB/passing/<n>.meta.json (no log). A failed run whose log lacks the expected failure
// line is dropped, never relabeled (re-run the script to top up). Log text is never edited; a log
// longer than 64 KB keeps only its last 64 KB. Nothing here is simulated: every capture is real.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const RAW = path.join(ROOT, 'demo/raw/weekB');
const LOG_CAP = 64 * 1024;
const NODE = 'node:24-bookworm-slim';
const GO = 'golang:1.24-bookworm';

// Same mapping as demo/build-seed.ts scriptOf, so each passing stub pairs with a run of its job.
const SOURCE = {
  'shop-web': 'ts', 'shop-api': 'ts', cart: 'ts',
  billing: 'py', invoices: 'py', ledger: 'py',
  'infra-tools': 'infra', 'deploy-scripts': 'infra',
};
function scriptOf(run) {
  if (SOURCE[run.repo] === 'py' && run.job === 'test') return 'pytest';
  if (SOURCE[run.repo] === 'ts' && run.job === 'test') return 'test:integration';
  return run.job === 'build' ? 'build' : 'pull-base-images';
}

const NPM_ENV = {
  REGISTRY: 'http://registry.npm-mirror.invalid/',
  npm_config_fetch_retries: '2', npm_config_fetch_retry_mintimeout: '1000', npm_config_fetch_retry_maxtimeout: '2000',
};
const PINS = [['numpy==1.26.4', 'numpy'], ['scipy==1.11.4', 'scipy']];

// Failed-run tasks, keyed "cause|job". `pick` gives the env for run number i.
const FAIL = {
  'py314-pin|test': { image: 'python:3.14-slim', script: 'pytest', cmd: ['bash', '/src/py/run.sh'],
    env: (i) => ({ PIN: PINS[i % 2][0], MODULE: PINS[i % 2][1] }), expect: (l) => /metadata-generation-failed|No matching distribution/.test(l) },
  'port-collision|unit': { image: NODE, script: 'test:unit', cmd: ['bash', '/src/ts/run-unit.sh'],
    env: () => ({}), expect: (l) => /EADDRINUSE/.test(l) },
  'dns-dead-host|unit': { image: NODE, script: 'test:unit', cmd: ['bash', '/src/ts/run-npm.sh'],
    env: () => NPM_ENV, expect: (l) => /ENOTFOUND/.test(l) },
  'dns-dead-host|build': { image: NODE, script: 'build', cmd: ['bash', '/src/ts/run-npm.sh'],
    env: () => NPM_ENV, expect: (l) => /ENOTFOUND/.test(l) },
  'dns-dead-host|test': { image: 'python:3.12-slim', script: 'pytest', cmd: ['bash', '/src/py/run.sh'],
    env: (i) => ({ PIN: PINS[i % 2][0], MODULE: PINS[i % 2][1],
      PIP_ARGS: '--retries 1 --index-url http://pypi-mirror.invalid/simple/ --trusted-host pypi-mirror.invalid' }),
    expect: (l) => /Name or service not known|Temporary failure in name resolution|NameResolutionError/.test(l) },
  'dns-dead-host|image': { image: NODE, script: 'pull-base-images', cmd: ['node', '/src/infra/pull-artifacts.mjs'],
    env: () => ({ ARTIFACT_URL: 'https://artifacts.corp-mirror.invalid/v2/base/manifests/latest' }), expect: (l) => /ENOTFOUND/.test(l) },
  'oom-kill|test': { image: 'python:3.13-slim', script: 'pull-base-images', cmd: ['bash', '/src/infra/test.sh'],
    flags: ['--memory=96m', '--memory-swap=96m'], env: () => ({}), expect: (l, code) => code === 137 && /Killed/.test(l) },
  'go-regression|go-test': { image: GO, script: 'pull-base-images', cmd: ['bash', '/src/infra/go-test.sh'],
    env: () => ({ BRANCH: '1', GOCACHE: '/tmp/gocache' }), expect: (l) => /--- FAIL:/.test(l) },
};

// Passing-run tasks, keyed "job|source". The same jobs on the old runner image or without the fault.
const PASS = {
  'test|py': { image: 'python:3.12-slim', cmd: ['bash', '/src/py/run.sh'], env: (i) => ({ PIN: PINS[i % 2][0], MODULE: PINS[i % 2][1] }) },
  'unit|ts': { image: NODE, cmd: ['bash', '/src/ts/run-unit.sh'], env: () => ({ PORT_ORDERS: '3101', PORT_WEBHOOKS: '3102' }) },
  'build|ts': { image: NODE, cmd: ['bash', '-c', 'echo "==> node $(node --version)"; node --check /src/ts/worker.mjs && node --check /src/ts/parallel-tests.mjs'], env: () => ({}) },
  'image|infra': { image: NODE, cmd: ['node', '/src/infra/pull-artifacts.mjs'], env: () => ({ ARTIFACT_URL: 'https://registry.npmjs.org/-/ping' }) },
  'go-test|infra': { image: GO, cmd: ['bash', '/src/infra/go-test.sh'], env: () => ({ GOCACHE: '/tmp/gocache' }) },
  'test|infra': { image: 'python:3.13-slim', cmd: ['bash', '/src/infra/test.sh'], flags: ['--memory=256m', '--memory-swap=256m'], env: () => ({ SHARDS: '3' }) },
};

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[argv[i].slice(2)] = true;
    else out[argv[i].slice(2)] = argv[++i];
  }
  return out;
}

function capLog(buf) {
  if (buf.length <= LOG_CAP) return buf.toString('utf8');
  const tail = buf.subarray(buf.length - LOG_CAP);
  const nl = tail.indexOf(0x0a);
  return tail.subarray(nl >= 0 ? nl + 1 : 0).toString('utf8');
}

function runDocker(task, i) {
  const argv = ['run', '--rm', '-v', `${HERE}:/src:ro`, ...(task.flags ?? []),
    ...Object.entries(task.env(i)).flatMap(([k, v]) => ['-e', `${k}=${v}`]), task.image, ...task.cmd];
  return new Promise((resolve) => {
    const chunks = [];
    const child = spawn('docker', argv);
    child.stdout.on('data', (c) => chunks.push(c));
    child.stderr.on('data', (c) => chunks.push(c));
    child.on('close', (code) => resolve({
      exitCode: code ?? 1,
      log: capLog(Buffer.concat(chunks)),
      capturedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    }));
  });
}

// Claims the next free number in a folder by creating its meta file exclusively.
function claim(dir, meta) {
  fs.mkdirSync(dir, { recursive: true });
  const used = fs.readdirSync(dir).map((f) => Number.parseInt(f, 10)).filter(Number.isFinite);
  let n = used.length ? Math.max(...used) + 1 : 1;
  for (;;) {
    try {
      fs.writeFileSync(path.join(dir, `${n}.meta.json`), `${JSON.stringify(meta, null, 2)}\n`, { flag: 'wx' });
      return n;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      n++;
    }
  }
}

function have(folder, predicate) {
  const dir = path.join(RAW, folder);
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir).filter((f) => f.endsWith('.meta.json'))
    .filter((f) => predicate(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))).length;
}

function plan(schedule, extra) {
  const need = new Map();
  for (const r of schedule.runs) {
    const key = r.status === 'failed' ? `fail:${r.cause}|${r.job}` : `pass:${r.job}|${SOURCE[r.repo]}|${scriptOf(r)}`;
    need.set(key, (need.get(key) ?? 0) + 1);
  }
  const todo = [];
  for (const [key, count] of need) {
    const [kind, rest] = [key.slice(0, 4), key.slice(5)];
    if (kind === 'fail') {
      const [cause, job] = rest.split('|');
      const task = FAIL[rest];
      if (!task) throw new Error(`no capture task for failed ${cause} / ${job}`);
      const missing = count + extra - have(cause, (m) => m.job === job);
      todo.push({ key, count, missing: Math.max(0, missing), task, cause, job });
    } else {
      const [job, source, script] = rest.split('|');
      const task = PASS[`${job}|${source}`];
      if (!task) throw new Error(`no capture task for passing ${job} / ${source}`);
      const missing = count - have('passing', (m) => m.job === job && m.script === script);
      todo.push({ key, count, missing: Math.max(0, missing), task, job, script });
    }
  }
  return todo;
}

async function pool(items, par, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: par }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await fn(item);
  }));
}

const opts = args(process.argv.slice(2));
const schedule = JSON.parse(fs.readFileSync(path.join(RAW, 'schedule.json'), 'utf8'));
const todo = plan(schedule, Number(opts.extra ?? 0));
if (opts.plan) {
  for (const t of todo) console.log(`${t.key.padEnd(44)} need ${String(t.count).padStart(3)}  missing ${t.missing}`);
  process.exit(0);
}

const jobs = [];
for (const t of todo) for (let i = 0; i < t.missing; i++) jobs.push({ t, i });
console.log(`capturing ${jobs.length} runs`);
const tally = {};
await pool(jobs, Number(opts.par ?? 3), async ({ t, i }) => {
  const run = await runDocker(t.task, i);
  if (t.cause) {
    if (run.exitCode === 0 || !t.task.expect(run.log, run.exitCode)) {
      console.warn(`dropped ${t.key} #${i}: exit ${run.exitCode} without the expected failure line`);
      tally[`dropped ${t.key}`] = (tally[`dropped ${t.key}`] ?? 0) + 1;
      return;
    }
    const meta = { trueCauseId: t.cause, job: t.job, script: t.task.script, image: t.task.image, exitCode: run.exitCode, capturedAt: run.capturedAt };
    const dir = path.join(RAW, t.cause);
    const n = claim(dir, meta);
    fs.writeFileSync(path.join(dir, `${n}.log`), run.log);
    tally[t.cause] = (tally[t.cause] ?? 0) + 1;
  } else {
    if (run.exitCode !== 0) {
      console.warn(`dropped passing ${t.key} #${i}: exit ${run.exitCode}`);
      return;
    }
    claim(path.join(RAW, 'passing'), { trueCauseId: null, job: t.job, script: t.script, image: t.task.image, exitCode: 0, capturedAt: run.capturedAt });
    tally.passing = (tally.passing ?? 0) + 1;
  }
});
console.log(JSON.stringify(tally));
