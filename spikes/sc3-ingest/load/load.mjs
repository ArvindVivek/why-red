// SC3 load and seeding-speed test. Node 22, no dependencies (global fetch).
//
//   node load/load.mjs probe   size and secret checks: 127 KB -> 202, 129 KB -> 413, bad secret -> 401, bad JSON -> 400
//   node load/load.mjs load    SC3_RATE posts a minute (default 200) for SC3_MINUTES (default 3), 64 KB log tails
//   node load/load.mjs seed    214 payloads as fast as SC3_CONCURRENCY allows (default 8), time to the last row
//
// The web trigger URL and secret come from SC3_URL and SC3_SECRET, or from load/.env.local (gitignored) with lines
// SC3_URL=... and SC3_SECRET=.... Neither is ever printed: output names the host only.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const OUT_DIR = join(HERE, 'out');
const WEEK_A_PAYLOADS = join(REPO, 'seed', 'weekA', 'payloads.json');

// Build-plan section 3 numbers.
const PASS_P95_MS = 60_000;
const PASS_SEED_MS = 8 * 60_000;
const SEED_COUNT = 214;
const LOG_TAIL_BYTES = 64 * 1024;

function config() {
  const file = join(HERE, '.env.local');
  const fromFile = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m) fromFile[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  const get = (k, d) => process.env[k] ?? fromFile[k] ?? d;
  const url = get('SC3_URL');
  const secret = get('SC3_SECRET');
  if (!url || !secret) {
    console.error('Set SC3_URL and SC3_SECRET (environment, or load/.env.local). See README step 4.');
    process.exit(2);
  }
  return {
    url,
    secret,
    host: new URL(url).host,
    rate: Number(get('SC3_RATE', '200')),
    minutes: Number(get('SC3_MINUTES', '3')),
    concurrency: Number(get('SC3_CONCURRENCY', '8')),
    waitSeconds: Number(get('SC3_WAIT_S', '600')),
  };
}

// A log tail of exactly `bytes` ASCII bytes that looks like a CI log, so any size check sees real text.
function logTail(bytes, seed) {
  const line = `2026-11-28T10:00:00Z [build ${seed}] npm ERR! code ECONNRESET while fetching a package tarball\n`;
  return line.repeat(Math.ceil(bytes / line.length)).slice(0, bytes);
}

// Follows IngestPayload (src/contracts.ts). sc3Batch and sc3PostedAt are spike-only timing fields.
function syntheticPayload(i, batch, tailBytes = LOG_TAIL_BYTES) {
  const repo = `sample-repo-${(i % 8) + 1}`;
  return {
    ci: 'other',
    repo,
    branch: `SHOP-${100 + (i % 40)}-spike`,
    defaultBranch: 'main',
    sha: (i.toString(16).padStart(8, '0') + 'a'.repeat(32)).slice(0, 40),
    job: 'test',
    attempt: 1,
    runId: `${batch}-${i}`,
    runUrl: `https://example.invalid/${repo}/runs/${i}`,
    status: 'failed',
    startedAt: new Date(Date.now() - 120_000).toISOString(),
    logTail: logTail(tailBytes, i),
    simulated: true,
  };
}

function loadSeedPayloads(batch) {
  if (!existsSync(WEEK_A_PAYLOADS)) {
    return { source: 'synthetic', payloads: Array.from({ length: SEED_COUNT }, (_, i) => syntheticPayload(i, batch)) };
  }
  const raw = JSON.parse(readFileSync(WEEK_A_PAYLOADS, 'utf8'));
  const list = Array.isArray(raw) ? raw : raw.payloads ?? [];
  // A fresh runId per batch, so a rerun is not folded into the rows of the last one (run_id is the primary key).
  const payloads = list.slice(0, SEED_COUNT).map((p, i) => ({ ...p, runId: `${p.runId ?? i}~${batch}` }));
  return { source: `seed/weekA/payloads.json (${list.length} in file)`, payloads };
}

async function post(cfg, body, { secret = cfg.secret, raw } = {}) {
  const started = Date.now();
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sc3-secret': secret },
      body: raw ?? JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, ms: Date.now() - started, reason: res.ok ? undefined : text.slice(0, 200) };
  } catch (e) {
    // The error cause can name the URL; only its code is printed.
    return { status: 0, ms: Date.now() - started, reason: e?.cause?.code ?? e?.name ?? 'fetch failed' };
  }
}

async function readResults(cfg, batch) {
  const u = new URL(cfg.url);
  u.searchParams.set('results', batch);
  const t0 = Date.now();
  const res = await fetch(u, { headers: { 'x-sc3-secret': cfg.secret } });
  const t1 = Date.now();
  if (!res.ok) return { ok: false, status: res.status };
  const body = await res.json();
  // Server clock minus local clock, from the midpoint of the request. Post-to-row subtracts a local post time from
  // a server row time, so it is corrected by this offset; receive-to-row uses server times only.
  return { ok: true, rows: body.rows, offsetMs: body.now - Math.round((t0 + t1) / 2) };
}

async function waitForRows(cfg, batch, expected, startedAt) {
  const deadline = Date.now() + cfg.waitSeconds * 1000;
  let last = { rows: [] };
  while (Date.now() < deadline) {
    last = await readResults(cfg, batch);
    if (!last.ok) console.log(`  results read failed: HTTP ${last.status}`);
    const n = last.rows?.length ?? 0;
    console.log(`  rows ${n}/${expected} at +${((Date.now() - startedAt) / 1000).toFixed(0)} s`);
    if (n >= expected) break;
    await new Promise((r) => setTimeout(r, 10_000));
  }
  return last;
}

function pct(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

function stats(values) {
  const max = values.length ? Math.max(...values) : null;
  return { n: values.length, p50: pct(values, 50), p95: pct(values, 95), max };
}

function save(name, data) {
  mkdirSync(OUT_DIR, { recursive: true });
  const file = join(OUT_DIR, `${name}.json`);
  writeFileSync(file, JSON.stringify(data, null, 2));
  console.log(`Full results: ${file}`);
}

function countStatuses(responses) {
  const counts = {};
  for (const r of responses) counts[r.status] = (counts[r.status] ?? 0) + 1;
  return counts;
}

async function probe(cfg) {
  const batch = `probe-${Date.now()}`;
  const sized = (target) => {
    // Pad the tail so the whole JSON body is `target` bytes. JSON writes each newline as two bytes, so the tail
    // is shrunk by the measured excess until the encoded body fits exactly.
    const base = { ...syntheticPayload(0, batch, 0), runId: `${batch}-${target}` };
    let tailBytes = target - Buffer.byteLength(JSON.stringify(base));
    let body = '';
    for (let i = 0; i < 10; i++) {
      body = JSON.stringify({ ...base, logTail: logTail(tailBytes, 0) });
      const excess = Buffer.byteLength(body) - target;
      if (excess === 0) break;
      tailBytes -= excess;
    }
    return body;
  };
  const checks = [
    ['127 KB body', 202, () => post(cfg, null, { raw: sized(127 * 1024) })],
    ['129 KB body', 413, () => post(cfg, null, { raw: sized(129 * 1024) })],
    ['wrong secret', 401, () => post(cfg, syntheticPayload(1, batch), { secret: 'wrong-secret-of-same-shape' })],
    ['no secret', 401, () => post(cfg, syntheticPayload(2, batch), { secret: '' })],
    ['bad JSON', 400, () => post(cfg, null, { raw: '{not json' })],
  ];
  let pass = true;
  console.log(`Probe against ${cfg.host}`);
  for (const [name, want, run] of checks) {
    const r = await run();
    const ok = r.status === want;
    pass &&= ok;
    const why = ok ? '' : ` ${r.reason}`;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}: HTTP ${r.status} (want ${want}) in ${r.ms} ms${why}`);
  }
  console.log(`Probe ${pass ? 'PASS' : 'FAIL'}`);
}

async function load(cfg) {
  const batch = `load-${Date.now()}`;
  const total = Math.round(cfg.rate * cfg.minutes);
  const gapMs = 60_000 / cfg.rate;
  console.log(`Load against ${cfg.host}: ${total} posts, ${cfg.rate} a minute for ${cfg.minutes} min, batch ${batch}`);
  const startedAt = Date.now();
  const inFlight = [];
  for (let i = 0; i < total; i++) {
    // Even spacing against the start time, so a slow response never slows the sending rate.
    const due = startedAt + i * gapMs;
    const wait = due - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const body = { ...syntheticPayload(i, batch), sc3Batch: batch, sc3PostedAt: Date.now() };
    inFlight.push(post(cfg, body).then((r) => ({ ...r, runId: body.runId, postedAt: body.sc3PostedAt })));
    if (i % 50 === 49) console.log(`  sent ${i + 1}/${total}`);
  }
  const responses = await Promise.all(inFlight);
  const accepted = responses.filter((r) => r.status === 202);
  const postMs = stats(responses.map((r) => r.ms));
  console.log(`  responses: ${JSON.stringify(countStatuses(responses))}; post ms ${JSON.stringify(postMs)}`);

  const res = await waitForRows(cfg, batch, accepted.length, startedAt);
  const rows = res.rows ?? [];
  const offset = res.offsetMs ?? 0;
  // Row: [runId, postedAt (local clock), receivedAt, enqueuedAt, processedAt (server clock), dupCount].
  const postToRow = rows.map((r) => r[4] - offset - r[1]);
  const receiveToRow = rows.map((r) => r[4] - r[2]);
  const summary = {
    batch,
    host: cfg.host,
    sent: total,
    statuses: countStatuses(responses),
    rows: rows.length,
    missingRows: accepted.length - rows.length,
    duplicates: rows.filter((r) => r[5] > 0).length,
    clockOffsetMs: offset,
    postToRowMs: stats(postToRow),
    receiveToRowMs: stats(receiveToRow),
    postMs,
  };
  const p95 = summary.postToRowMs.p95;
  const pass = rows.length === total && p95 !== null && p95 <= PASS_P95_MS;
  console.log(JSON.stringify(summary, null, 2));
  console.log(
    `RESULT load ${pass ? 'PASS' : 'FAIL'}: ${rows.length}/${total} rows, p95 post-to-row ` +
      `${summary.postToRowMs.p95} ms (pass <= ${PASS_P95_MS}), clock offset ${offset} ms`,
  );
  const compact = responses.map(({ runId, status, ms, reason }) => ({ runId, status, ms, reason }));
  save(batch, { summary, responses: compact });
}

async function seed(cfg) {
  const batch = `seed-${Date.now()}`;
  const { source, payloads } = loadSeedPayloads(batch);
  console.log(`Seed speed against ${cfg.host}: ${payloads.length} payloads from ${source}`);
  console.log(`  concurrency ${cfg.concurrency}`);
  const startedAt = Date.now();
  const responses = [];
  let next = 0;
  const worker = async () => {
    while (next < payloads.length) {
      const p = payloads[next++];
      const body = { ...p, sc3Batch: batch, sc3PostedAt: Date.now() };
      responses.push({ ...(await post(cfg, body)), runId: body.runId });
    }
  };
  await Promise.all(Array.from({ length: cfg.concurrency }, worker));
  const sentMs = Date.now() - startedAt;
  const accepted = responses.filter((r) => r.status === 202).length;
  console.log(`  all posted in ${(sentMs / 1000).toFixed(1)} s; responses ${JSON.stringify(countStatuses(responses))}`);

  const res = await waitForRows(cfg, batch, accepted, startedAt);
  const rows = res.rows ?? [];
  const offset = res.offsetMs ?? 0;
  const localStartOnServer = startedAt + offset;
  const processed = rows.map((r) => r[4]);
  const summary = {
    batch,
    host: cfg.host,
    source,
    payloads: payloads.length,
    statuses: countStatuses(responses),
    rows: rows.length,
    allPostedMs: sentMs,
    firstRowMs: processed.length ? Math.min(...processed) - localStartOnServer : null,
    lastRowMs: processed.length ? Math.max(...processed) - localStartOnServer : null,
    clockOffsetMs: offset,
    postMs: stats(responses.map((r) => r.ms)),
  };
  const lastRow = summary.lastRowMs;
  const pass = rows.length === payloads.length && lastRow !== null && lastRow <= PASS_SEED_MS;
  console.log(JSON.stringify(summary, null, 2));
  console.log(
    `RESULT seed ${pass ? 'PASS' : 'FAIL'}: ${rows.length}/${payloads.length} rows, last row at ` +
      `${lastRow === null ? '-' : (lastRow / 1000).toFixed(1)} s (pass <= ${PASS_SEED_MS / 1000} s)`,
  );
  save(batch, { summary, responses });
}

const mode = process.argv[2];
const modes = { probe, load, seed };
if (!modes[mode]) {
  console.error('Usage: node load/load.mjs probe|load|seed');
  process.exit(2);
}
await modes[mode](config());
