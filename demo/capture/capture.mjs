#!/usr/bin/env node
// Captures real CI failure logs for the demo week by running the sample repos in Docker.
//
//   node demo/capture/capture.mjs --week A --task <task> --runs <n> [--work <dir>]
//   node demo/capture/capture.mjs --week A --check
//
// Each task runs one job many times inside one container and writes, per run, either
//   demo/raw/week<X>/<trueCauseId>/<n>.log + <n>.meta.json   (the run failed)
//   demo/raw/week<X>/passing/<n>.meta.json                    (the run passed; no log is kept)
// The true cause is what the task ran, recorded here at capture time. A failed run whose log lacks the
// task's expected failure line (for example a real network hiccup during a fixture run) is dropped,
// never relabeled. Log text is never edited; a log longer than 64 KB keeps only its last 64 KB.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SOURCES = path.join(ROOT, 'demo/sources');
const LOG_CAP = 64 * 1024;
const NODE_IMAGE = 'node:24-bookworm-slim';
const NET = 'sc-capture';
const MIRROR_ALIAS = 'npm-mirror.internal';
const STUB_PORT = 5055;

// The minimum logs per cause for Week A (build-plan WP-D1), and passing stubs.
const TARGETS = {
  'tsc-missing': 30,
  'npm-timeout': 25,
  'docker-429': 10,
  'fixture-race': 60,
  timing: 15,
  'billing-regression': 12,
  passing: 60,
};
const FIXTURE_TESTS = 14;

const nodeMount = (work) => ['-v', `${path.join(work, 'node24')}:/opt/node:ro`];

const TASKS = {
  // ubuntu:26.04 ships no global tsc; the build script calls it, so the build step fails (exit 127).
  tsc: { cause: 'tsc-missing', source: 'ts-shop', job: 'build', script: 'build', image: 'ubuntu:26.04',
    loop: 'build.sh', mounts: nodeMount, expect: /tsc: command not found/ },
  // The older runner image with a global tsc, as it used to ship: passing builds.
  'build-pass': { cause: null, source: 'ts-shop', job: 'build', script: 'build', image: 'ubuntu:24.04',
    loop: 'build.sh', mounts: nodeMount, env: { GLOBAL_TSC: '1' } },
  'npm-build': { cause: 'npm-timeout', source: 'ts-shop', job: 'build', script: 'build', image: NODE_IMAGE,
    loop: 'npm.sh', mirror: true, env: { SCRIPT: 'build', REGISTRY: `http://${MIRROR_ALIAS}/` },
    expect: /network timeout at/ },
  'npm-test': { cause: 'npm-timeout', source: 'ts-shop', job: 'test', script: 'test:unit', image: NODE_IMAGE,
    loop: 'npm.sh', mirror: true, env: { SCRIPT: 'test:unit', REGISTRY: `http://${MIRROR_ALIAS}/` },
    expect: /network timeout at/ },
  fixture: { cause: 'fixture-race', source: 'ts-shop', job: 'test', script: 'test:integration', image: NODE_IMAGE,
    loop: 'jest.sh', env: { SCRIPT: 'test:integration' }, expect: /database is locked|SQLITE_BUSY/ },
  timing: { cause: 'timing', source: 'ts-shop', job: 'test', script: 'test:unit', image: NODE_IMAGE,
    loop: 'jest.sh', env: { SCRIPT: 'test:unit' }, expect: /deadline exceeded/ },
  billing: { cause: 'billing-regression', source: 'py-billing', job: 'test', script: 'pytest', image: 'python:3.13-slim',
    loop: 'pytest.sh', env: { VERSION: '9f3e1c2' }, expect: /AssertionError/ },
  'billing-good': { cause: null, source: 'py-billing', job: 'test', script: 'pytest', image: 'python:3.13-slim',
    loop: 'pytest.sh', env: { VERSION: '' } },
  'billing-fixed': { cause: null, source: 'py-billing', job: 'test', script: 'pytest', image: 'python:3.13-slim',
    loop: 'pytest.sh', env: { VERSION: 'c4d5e6f' } },
  // SIMULATED 429: the host Docker client pulls from a local stub registry that always answers 429.
  docker: { cause: 'docker-429', source: 'infra', job: 'image', script: 'pull-base-images', host: true,
    simulated: true, expect: /toomanyrequests/ },
};

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[a.slice(2)] = true;
    else out[a.slice(2)] = argv[++i];
  }
  return out;
}

function docker(argv, opts = {}) {
  return spawnSync('docker', argv, { encoding: 'utf8', ...opts });
}

function capLog(buf) {
  if (buf.length <= LOG_CAP) return buf.toString('utf8');
  // Cut on a line start so the kept tail never begins mid-character or mid-line.
  const tail = buf.subarray(buf.length - LOG_CAP);
  const nl = tail.indexOf(0x0a);
  return tail.subarray(nl >= 0 ? nl + 1 : 0).toString('utf8');
}

function testNamesOf(task, log) {
  const names = new Set();
  if (task.loop === 'jest.sh') {
    for (const m of log.matchAll(/^\s*● (.+ › .+)$/gm)) names.add(m[1].trim());
  } else if (task.loop === 'pytest.sh') {
    for (const m of log.matchAll(/^FAILED (\S+)/gm)) names.add(m[1]);
  }
  return [...names];
}

// Claims the next free number in a folder by creating its meta file exclusively, so parallel tasks never collide.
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

function record(rawDir, task, image, run) {
  const passed = run.exitCode === 0;
  const base = { job: task.job, source: task.source, script: task.script, image, exitCode: run.exitCode };
  if (task.simulated) base.simulated = true;
  if (passed) {
    claim(path.join(rawDir, 'passing'), { trueCauseId: null, ...base, capturedAt: run.capturedAt });
    return 'passing';
  }
  if (!task.cause || !task.expect.test(run.log)) {
    console.warn(`dropped run ${run.i}: exit ${run.exitCode} without the expected failure line`);
    return 'dropped';
  }
  const meta = { trueCauseId: task.cause, ...base };
  const names = testNamesOf(task, run.log);
  if (names.length) meta.testNames = names;
  meta.capturedAt = run.capturedAt;
  const dir = path.join(rawDir, task.cause);
  const n = claim(dir, meta);
  fs.writeFileSync(path.join(dir, `${n}.log`), run.log);
  return task.cause;
}

function ensureNode(work) {
  const dir = path.join(work, 'node24');
  if (fs.existsSync(path.join(dir, 'bin/node'))) return;
  const name = 'sc-node-src';
  docker(['rm', '-f', name]);
  docker(['create', '--name', name, NODE_IMAGE]);
  const cp = docker(['cp', `${name}:/usr/local`, dir]);
  docker(['rm', '-f', name]);
  if (cp.status !== 0) throw new Error(`could not copy node out of ${NODE_IMAGE}: ${cp.stderr}`);
}

function ensureMirror() {
  if (docker(['network', 'inspect', NET]).status !== 0) docker(['network', 'create', NET]);
  if (docker(['inspect', 'sc-npm-mirror']).status === 0) return;
  const r = docker(['run', '-d', '--rm', '--name', 'sc-npm-mirror', '--network', NET, '--network-alias', MIRROR_ALIAS,
    '-v', `${HERE}:/app:ro`, NODE_IMAGE, 'node', '/app/tarpit.mjs']);
  if (r.status !== 0) throw new Error(`could not start the npm mirror tarpit: ${r.stderr}`);
}

function ensureStubRegistry() {
  if (docker(['inspect', 'sc-stub-registry']).status === 0) return;
  const r = docker(['run', '-d', '--rm', '--name', 'sc-stub-registry', '-p', `${STUB_PORT}:${STUB_PORT}`,
    '-v', `${path.join(SOURCES, 'infra/stub-registry')}:/app:ro`, NODE_IMAGE, 'node', '/app/server.mjs']);
  if (r.status !== 0) throw new Error(`could not start the stub registry: ${r.stderr}`);
}

function runContainer(task, runs, work) {
  const outDir = fs.mkdtempSync(path.join(work, `out-${task.name}-`));
  if (task.mounts) ensureNode(work);
  if (task.mirror) ensureMirror();
  const env = { RUNS: String(runs), ...task.env };
  const argv = ['run', '--rm',
    '-v', `${path.join(SOURCES, task.source)}:/src:ro`,
    '-v', `${outDir}:/out`,
    '-v', `${path.join(HERE, 'loops')}:/loops:ro`,
    ...(task.mounts ? task.mounts(work) : []),
    ...(task.mirror ? ['--network', NET] : []),
    ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
    task.image, 'bash', `/loops/${task.loop}`];
  const r = docker(argv, { stdio: 'inherit' });
  if (r.status !== 0) console.warn(`container exited ${r.status}; keeping the runs it finished`);
  const done = [];
  for (let i = 1; i <= runs; i++) {
    const exitFile = path.join(outDir, `${i}.exit`);
    if (!fs.existsSync(exitFile)) break;
    done.push({
      i,
      exitCode: Number(fs.readFileSync(exitFile, 'utf8').trim()),
      capturedAt: fs.readFileSync(path.join(outDir, `${i}.time`), 'utf8').trim(),
      log: capLog(fs.readFileSync(path.join(outDir, `${i}.log`))),
    });
  }
  return done;
}

function runHost(task, runs) {
  ensureStubRegistry();
  const script = path.join(SOURCES, 'infra/scripts/pull-base-images.sh');
  const done = [];
  for (let i = 1; i <= runs; i++) {
    const capturedAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const r = spawnSync('bash', ['-c', 'bash "$0" 2>&1', script], {
      env: { ...process.env, REGISTRY: `localhost:${STUB_PORT}` },
    });
    done.push({ i, exitCode: r.status ?? 1, capturedAt, log: capLog(r.stdout) });
  }
  return done;
}

function capture(week, name, runs, work) {
  const task = TASKS[name];
  if (!task) throw new Error(`unknown task "${name}"; tasks: ${Object.keys(TASKS).join(', ')}`);
  task.name = name;
  const rawDir = path.join(ROOT, `demo/raw/week${week}`);
  fs.mkdirSync(work, { recursive: true });
  let image = task.image;
  if (task.host) image = `docker-cli-${docker(['version', '--format', '{{.Client.Version}}']).stdout.trim()} (host)`;
  const done = task.host ? runHost(task, runs) : runContainer(task, runs, work);
  const tally = {};
  for (const run of done) {
    const where = record(rawDir, task, image, run);
    tally[where] = (tally[where] ?? 0) + 1;
  }
  console.log(`${name}: ${done.length} runs -> ${JSON.stringify(tally)}`);
}

function check(week) {
  const rawDir = path.join(ROOT, `demo/raw/week${week}`);
  let ok = true;
  for (const [cause, target] of Object.entries(TARGETS)) {
    const dir = path.join(rawDir, cause);
    const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    const count = files.filter((f) => f.endsWith(cause === 'passing' ? '.meta.json' : '.log')).length;
    const pass = count >= target;
    ok &&= pass;
    console.log(`${pass ? 'ok  ' : 'MISS'} ${cause.padEnd(20)} ${String(count).padStart(4)} / ${target}`);
  }
  const fixtureDir = path.join(rawDir, 'fixture-race');
  const tests = new Set();
  if (fs.existsSync(fixtureDir)) {
    for (const f of fs.readdirSync(fixtureDir).filter((x) => x.endsWith('.meta.json'))) {
      for (const t of JSON.parse(fs.readFileSync(path.join(fixtureDir, f), 'utf8')).testNames ?? []) tests.add(t);
    }
  }
  const spread = tests.size >= FIXTURE_TESTS;
  ok &&= spread;
  console.log(`${spread ? 'ok  ' : 'MISS'} ${'fixture tests seen'.padEnd(20)} ${String(tests.size).padStart(4)} / ${FIXTURE_TESTS}`);
  return ok;
}

const opts = args(process.argv.slice(2));
const week = opts.week;
if (week !== 'A' && week !== 'B') {
  console.error('Pass --week A or --week B.');
  process.exit(1);
}
if (opts.check) {
  process.exit(check(week) ? 0 : 1);
}
if (typeof opts.task !== 'string') {
  console.error(`Pass --task <name> (${Object.keys(TASKS).join(', ')}) or --check.`);
  process.exit(1);
}
const work = typeof opts.work === 'string' ? opts.work : path.join(os.tmpdir(), 'same-cause-capture');
capture(week, opts.task, Number(opts.runs ?? 10), work);
