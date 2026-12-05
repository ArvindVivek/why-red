#!/usr/bin/env node
// Writes demo/raw/weekB/schedule.json: the Week B timeline (day 1 = Mon 2026-11-23).
//
//   node demo/sources/weekB/make-schedule.mjs
//
// The five true causes and how they are placed (this file fixes the timeline only; the logs are
// captured for real by capture-weekB.mjs):
//   py314-pin       billing/invoices/ledger "test" move to runner image ubuntu-26.04 on day 3 08:30; the pinned
//                   package cannot build on its Python 3.14, so every py test run from then on fails.
//   port-collision  random "unit" failures of shop-web/shop-api/cart on main and on branches, all five days.
//   dns-dead-host   one outage window on day 2 (13:10-16:10 UTC): every job that reaches the network fails.
//   oom-kill        infra-tools "test" is killed (exit 137) on roughly half its runs, every day.
//   go-regression   SHOP-168's commits on infra-tools break "go-test"; its fix on day 4 passes, then it merges.
// Everything is deterministic (seeded hash for shas, seeded shuffle for the random failures).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../raw/weekB/schedule.json');
const DAY1 = '2026-11-23';
const PORT_FAILURES = 20;
const OOM_FAILURES = 14;

const at = (day, hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.parse(`${DAY1}T00:00:00Z`) + (day - 1) * 86_400_000 + (h * 60 + m) * 60_000)
    .toISOString().replace('.000Z', 'Z');
};
const dayOf = (iso) => Math.floor((Date.parse(iso) - Date.parse(`${DAY1}T00:00:00Z`)) / 86_400_000) + 1;
const addMinutes = (iso, n) => new Date(Date.parse(iso) + n * 60_000).toISOString().replace('.000Z', 'Z');
const shaFor = (label) => createHash('sha1').update(`same-cause/weekB/${label}`).digest('hex');

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = seeded(20261123);

const SOURCE = {
  'shop-web': 'ts', 'shop-api': 'ts', cart: 'ts',
  billing: 'py', invoices: 'py', ledger: 'py',
  'infra-tools': 'infra', 'deploy-scripts': 'infra',
};
const JOBS = {
  ts: [['unit', 0], ['build', 1]],
  py: [['test', 0]],
  'infra-tools': [['go-test', 0], ['test', 1]],
  'deploy-scripts': [['image', 0]],
};
const jobsOf = (repo) => JOBS[SOURCE[repo] === 'infra' ? repo : SOURCE[repo]];

const PY_SWITCH = at(3, '08:30');
const DNS_FROM = at(2, '13:10');
const DNS_TO = at(2, '16:10');

const ITEMS = {
  161: ['shop-web', 'refund-export', 231], 162: ['shop-api', 'order-webhooks', 96],
  163: ['cart', 'bundle-pricing', 78], 164: ['billing', 'late-fees', 151],
  165: ['invoices', 'tax-ids', 58], 166: ['ledger', 'period-close', 44],
  167: ['shop-web', 'search-filters', 233], 168: ['infra-tools', 'retry-backoff', 37],
  169: ['deploy-scripts', 'canary-flag', 29], 170: ['shop-api', 'rate-limits', 99],
  171: ['cart', 'abandoned-reminders', 81], 172: ['billing', 'proration', 154],
  173: ['invoices', 'dunning-emails', 61], 174: ['ledger', 'fx-rounding', 47],
  175: ['infra-tools', 'log-shipper', 39],
};
const branchName = (item) => `feature/SHOP-${item}-${ITEMS[item][1]}`;

const runs = [];
const repos = new Map(Object.keys(SOURCE).map((r) => [r, {
  main: { sha: shaFor(`${r}/main/0`), parent: null, bad: false }, branches: new Map(), count: 0,
}]));

function commit(repo, label, parent, bad) {
  const s = repos.get(repo);
  s.count += 1;
  return { sha: shaFor(`${repo}/${label}/${s.count}`), parent: parent.sha, bad: bad ?? parent.bad };
}

function emit(startAt, repo, branch, c, branchShas, pr, prOpenedAt, only) {
  for (const [job, offset] of jobsOf(repo)) {
    if (only && job !== only) continue;
    const startedAt = addMinutes(startAt, offset);
    const runnerImage = SOURCE[repo] === 'py' && startedAt >= PY_SWITCH ? 'ubuntu-26.04' : 'ubuntu-24.04';
    let cause = null;
    const dnsJob = job === 'unit' || job === 'build' || job === 'test' && SOURCE[repo] === 'py' || job === 'image';
    if (dnsJob && startedAt >= DNS_FROM && startedAt < DNS_TO) cause = 'dns-dead-host';
    else if (SOURCE[repo] === 'py' && runnerImage === 'ubuntu-26.04') cause = 'py314-pin';
    else if (job === 'go-test' && c.bad) cause = 'go-regression';
    const run = {
      repo, branch, sha: c.sha, branchShas: [...branchShas], prNumber: pr, prOpenedAt, job, runnerImage,
      startedAt, status: cause ? 'failed' : 'passed', cause,
    };
    if (c.parent) run.parentSha = c.parent;
    runs.push(run);
  }
}

const main = (day, hhmm, repo) => {
  const s = repos.get(repo);
  s.main = commit(repo, 'main', s.main, false);
  emit(at(day, hhmm), repo, 'main', s.main, [], null, null);
};
const branch = (day, hhmm, item, opts = {}) => {
  const [repo, , pr] = ITEMS[item];
  const s = repos.get(repo);
  let b = s.branches.get(item);
  if (!b) { b = { commits: [], prOpenedAt: null }; s.branches.set(item, b); }
  b.commits.unshift(commit(repo, branchName(item), b.commits[0] ?? s.main, opts.bad ?? false));
  emit(at(day, hhmm), repo, branchName(item), b.commits[0], b.commits.map((c) => c.sha),
    b.prOpenedAt ? pr : null, b.prOpenedAt);
};
const openPr = (day, hhmm, item) => { repos.get(ITEMS[item][0]).branches.get(item).prOpenedAt = at(day, hhmm); };
const merge = (day, hhmm, item) => {
  const s = repos.get(ITEMS[item][0]);
  const b = s.branches.get(item);
  s.main = b.commits[0];
  s.branches.delete(item);
  emit(at(day, hhmm), ITEMS[item][0], 'main', s.main, [], null, null);
};
/** Re-runs one job of the branch's newest commit (same sha, new run). */
const rerun = (day, hhmm, item, job) => {
  const [repo, , pr] = ITEMS[item];
  const b = repos.get(repo).branches.get(item);
  emit(at(day, hhmm), repo, branchName(item), b.commits[0], b.commits.map((c) => c.sha),
    b.prOpenedAt ? pr : null, b.prOpenedAt, job);
};

// ---- Day 1 (Mon): everything on ubuntu-24.04, quiet and mostly green.
main(1, '09:10', 'shop-web'); main(1, '09:25', 'shop-api'); main(1, '09:30', 'billing');
branch(1, '09:40', 161); openPr(1, '09:45', 161);
main(1, '09:50', 'infra-tools'); main(1, '10:05', 'cart'); main(1, '10:15', 'deploy-scripts');
branch(1, '10:20', 164); openPr(1, '10:25', 164);
branch(1, '11:00', 162); openPr(1, '11:05', 162);
branch(1, '11:10', 175); openPr(1, '11:15', 175);
main(1, '11:40', 'invoices'); main(1, '12:30', 'infra-tools'); main(1, '13:00', 'ledger');
branch(1, '13:30', 161);
branch(1, '14:10', 175); branch(1, '14:20', 163); openPr(1, '14:25', 163);
main(1, '15:10', 'billing'); main(1, '15:50', 'shop-api');

// ---- Day 2 (Tue): the network outage window is 13:10-16:10; SHOP-168 breaks go-test.
main(2, '09:05', 'shop-web'); main(2, '09:20', 'infra-tools'); main(2, '09:30', 'shop-api');
main(2, '09:40', 'deploy-scripts'); main(2, '09:45', 'billing'); main(2, '10:10', 'cart');
branch(2, '10:30', 168, { bad: true }); openPr(2, '10:40', 168);
branch(2, '10:50', 161); main(2, '10:55', 'ledger'); rerun(2, '11:15', 168, 'go-test');
branch(2, '11:30', 163); branch(2, '12:00', 165); openPr(2, '12:05', 165);
main(2, '12:10', 'infra-tools'); branch(2, '12:20', 167); openPr(2, '12:25', 167);
main(2, '13:20', 'deploy-scripts'); main(2, '13:25', 'shop-web'); main(2, '13:40', 'billing');
main(2, '14:00', 'shop-api'); branch(2, '14:30', 168, { bad: true }); main(2, '14:35', 'cart');
main(2, '14:45', 'deploy-scripts'); main(2, '14:50', 'invoices'); rerun(2, '14:55', 168, 'go-test');
branch(2, '15:10', 162); main(2, '15:30', 'ledger'); main(2, '15:40', 'deploy-scripts');
branch(2, '15:50', 170); openPr(2, '15:55', 170);
main(2, '16:20', 'ledger'); branch(2, '16:20', 175); main(2, '16:30', 'shop-web'); main(2, '16:40', 'invoices');
main(2, '16:50', 'infra-tools'); main(2, '17:00', 'cart'); main(2, '17:10', 'deploy-scripts');

// ---- Day 3 (Wed): py repos move to ubuntu-26.04 at 08:30 (Python 3.14 only); SHOP-168 still broken.
main(3, '08:45', 'shop-web'); main(3, '08:50', 'billing'); main(3, '09:15', 'shop-api');
branch(3, '09:20', 168, { bad: true }); main(3, '09:35', 'invoices'); branch(3, '09:50', 162);
rerun(3, '09:55', 168, 'go-test'); main(3, '10:05', 'infra-tools'); main(3, '10:25', 'cart');
main(3, '10:30', 'deploy-scripts'); main(3, '10:45', 'ledger'); branch(3, '11:05', 164);
branch(3, '11:40', 175); branch(3, '12:40', 167); branch(3, '13:10', 165); branch(3, '13:20', 163);
main(3, '13:40', 'infra-tools'); branch(3, '14:00', 169); openPr(3, '14:05', 169); main(3, '14:20', 'billing');
branch(3, '15:00', 167); branch(3, '15:05', 168, { bad: true }); branch(3, '15:25', 166); openPr(3, '15:30', 166);
rerun(3, '15:35', 168, 'go-test'); branch(3, '16:10', 161);
main(3, '16:50', 'deploy-scripts');

// ---- Day 4 (Thu): SHOP-168 is fixed at 10:10 and merges at 16:20; py tests still fail on 3.14.
main(4, '09:00', 'shop-web'); main(4, '09:20', 'billing'); branch(4, '09:40', 170);
main(4, '09:50', 'deploy-scripts'); branch(4, '10:10', 168, { bad: false }); main(4, '10:20', 'shop-api');
main(4, '10:50', 'invoices'); main(4, '11:10', 'cart'); main(4, '11:20', 'infra-tools'); main(4, '11:45', 'ledger');
branch(4, '12:10', 171); openPr(4, '12:15', 171); branch(4, '13:00', 161); branch(4, '13:35', 172); openPr(4, '13:40', 172);
branch(4, '13:50', 175); branch(4, '14:30', 174); openPr(4, '14:35', 174);
main(4, '15:15', 'infra-tools'); main(4, '15:25', 'cart'); branch(4, '15:40', 173); openPr(4, '15:45', 173);
main(4, '15:55', 'deploy-scripts'); merge(4, '16:20', 168);

// ---- Day 5 (Fri): the same faults, a quieter day.
main(5, '08:40', 'infra-tools'); main(5, '08:50', 'shop-web'); main(5, '09:10', 'billing');
main(5, '09:35', 'shop-api'); main(5, '09:55', 'deploy-scripts'); main(5, '10:15', 'cart');
branch(5, '10:20', 175); main(5, '10:30', 'ledger'); branch(5, '11:30', 161); branch(5, '11:40', 172);
main(5, '12:15', 'infra-tools'); merge(5, '12:30', 161); main(5, '13:30', 'invoices');
branch(5, '14:00', 171); merge(5, '14:30', 175); branch(5, '15:00', 174);
branch(5, '16:10', 167);

// ---- The random causes: chosen from the runs that could have hit them, by a seeded shuffle.
function pick(count, eligible, cause) {
  const pool = runs.filter(eligible);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  for (const r of pool.slice(0, count)) { r.cause = cause; r.status = 'failed'; }
}
pick(PORT_FAILURES, (r) => r.job === 'unit' && r.cause === null, 'port-collision');
pick(OOM_FAILURES, (r) => r.repo === 'infra-tools' && r.job === 'test' && r.cause === null, 'oom-kill');

// ---- Run ids in time order, and the branch-only flag.
runs.sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.repo.localeCompare(b.repo) || a.job.localeCompare(b.job));
runs.forEach((r, i) => { r.runId = String(5001 + i); });
for (const r of runs) {
  if (r.status === 'failed' && r.branch !== 'main') r.introducedByBranch = r.cause === 'go-regression';
}

const failed = runs.filter((r) => r.status === 'failed');
const byCause = {};
const days = {};
for (const r of failed) {
  byCause[r.cause] = (byCause[r.cause] ?? 0) + 1;
  (days[r.cause] ??= new Set()).add(dayOf(r.startedAt));
}
console.log(`runs ${runs.length}, failed ${failed.length}, passed ${runs.length - failed.length}`);
for (const [c, n] of Object.entries(byCause)) console.log(`  ${c}: ${n} on days ${[...days[c]].sort().join(',')}`);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const schedule = { week: 'B', day1: DAY1, expected: { causes: 5, issues: 4, banners: 1 }, runs };
fs.writeFileSync(OUT, `${JSON.stringify(schedule, null, 2)}\n`);
