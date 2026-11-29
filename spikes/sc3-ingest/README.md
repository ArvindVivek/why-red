# Spike SC3: the ingest path under load

**Question (build-plan section 3).** Can the web trigger take 200 posts per minute with a 64 KB `logTail` and push
each to the queue? What is the p95 from post to `sc_run` row? Does a 128 KB body cap behave? How fast can the
seeder push 214 runs (time to the first verdict)?

**Pass condition (copied from section 3).** p95 ≤ 60 s (research B6); 214 runs seeded in ≤ 8 minutes (B8 needs
≤ 10 minutes to first verdict).

**If it fails.** Seed in larger chunks; lower the demo week size to about 150 failures; record the change.

Only the lead runs steps 2 onward, and only after the owner unlock.

## What is in this folder
| File | What it does |
|---|---|
| `manifest.yml` | Web trigger `sc3-ingest`, queue consumer on `sc3-runs`, Forge SQL |
| `src/index.ts` | The web trigger (secret header, 128 KB cap, JSON and `runId` checks, queue push, `?results=` read-back) and the consumer (one row per run in `sc3_run`) |
| `load/load.mjs` | The load test, the seeding-speed test and the probe. Node 22, no dependencies |
| `.gitignore` | Keeps `load/.env.local` (URL and secret) and `load/out/` (timings) out of git |
| `shots/` | Screenshots you take go here |

Unsettled API details are marked `// VERIFY in SC3:` in the code and the manifest.

**How the timing works.** Each post carries `sc3PostedAt` (the load script's clock). The web trigger adds
`receivedAt` and `enqueuedAt`; the consumer adds `processedAt` when it writes the row. The script reads the rows
back and reports:
- **post-to-row**: `processedAt - postedAt`, corrected by the measured clock offset between this Mac and Forge.
  This is the pass number.
- **receive-to-row**: `processedAt - receivedAt`, server clocks only (no offset needed). A cross-check.

**Differences from the production app (on purpose).**
- The secret here is a Forge variable so the script can know it. Production generates one per install and keeps
  it with `kvs.setSecret` (CLAUDE.md, Secrets).
- The row table is `sc3_run`, a stand-in for `sc_run`. It holds only timing columns; there is no engine.
- The load script adds `~<batch>` to Week A run ids so a rerun does not collide with the last one.

## What you need before step 1
- The owner unlock and a Jira site (the SC1 or SC2 site is fine).
- Node 22 (`nvm use 22`). A stable network: the load test runs 3 minutes, then waits for rows.
- For a real seeding test, `seed/weekA/payloads.json` from WP-D2 (`npm run seed:build -- --week A`). Without it,
  the script uses 214 synthetic payloads of the same size and says so in its output.

## Run steps

### 1. Install, type-check, and syntax-check the script (local, no unlock needed)
```
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc3-ingest" install --no-audit --no-fund
npx --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc3-ingest" tsc --noEmit -p "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc3-ingest/tsconfig.json"
node --check "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc3-ingest/load/load.mjs"
```
Expect no output from either (0 errors).

### 2. Register, set the secret, lint, deploy, install (owner unlock)
```
cd "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc3-ingest"
forge settings set usage-analytics false     # once per Mac, if not done in SC1
forge register --name "Same Cause SC3"
openssl rand -hex 24                         # copy the output; it is the secret. Do not paste it anywhere public
forge variables set --encrypt -e development SC3_INGEST_SECRET <the secret>
forge lint
forge deploy -e development
forge install --site <site>.atlassian.net --product jira -e development
```
Record whether `forge lint` accepts the `consumer` block. If it does not, switch the consumer to the resolver form
named in the manifest comment, and record that.

### 3. Get the web trigger URL
```
forge webtrigger -e development
```
Pick `sc3-ingest`.

### 4. Give the script the URL and secret
With the Write tool or an editor, create
`/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc3-ingest/load/.env.local` with two lines:
```
SC3_URL=<the web trigger url>
SC3_SECRET=<the secret from step 2>
```
It is gitignored. The script never prints either value; its output names the host only.

### 5. Probe the checks (about 10 seconds)
```
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc3-ingest" run probe
```
Expect five `ok` lines and `Probe PASS`: 127 KB → 202, 129 KB → 413, wrong secret → 401, no secret → 401, bad
JSON → 400. Record any `FAIL` line in full. A 413 for the 127 KB body means the platform caps request size
lower than 128 KB: record the largest size that works (edit the 127 in `probe()` downward).

### 6. Load test: 200 posts a minute for 3 minutes (about 4 to 13 minutes)
```
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc3-ingest" run load
```
- It sends 600 posts, evenly spaced, each with a 64 KB `logTail`, and prints progress every 50.
- Then it reads rows back every 10 seconds until all 202-accepted posts have rows, or 10 minutes pass.
- Record from the last lines: the HTTP status counts (any 429 means the web trigger was rate limited), `rows`,
  `missingRows`, `duplicates`, `postToRowMs` (p50, p95, max), `receiveToRowMs`, `postMs` and `clockOffsetMs`.
- The pass line is `RESULT load PASS|FAIL`. Copy it as printed.
- Settings, all optional, set in the environment or in `load/.env.local`: `SC3_RATE` (posts a minute, default
  200), `SC3_MINUTES` (default 3), `SC3_WAIT_S` (seconds to wait for rows, default 600).

While it runs, open the Forge developer console (developer.atlassian.com, Your apps, Same Cause SC3,
Monitoring). Screenshot the invocations and errors charts after the run: `shots/sc3-monitoring-load.png`.

### 7. Seeding speed: 214 runs (about 2 to 10 minutes)
```
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc3-ingest" run seed-speed
```
- The first line says the source: `seed/weekA/payloads.json` or `synthetic`. Record it.
- It posts 214 payloads with 8 at a time (`SC3_CONCURRENCY`), then waits for rows.
- Record: `allPostedMs`, `firstRowMs`, `lastRowMs` and the status counts. The pass line is `RESULT seed PASS|FAIL`
  (last row within 8 minutes of the start).
- If it fails, rerun once with `SC3_CONCURRENCY=16` and record both runs.

### 8. Logs
```
forge logs -e development --since 30m
```
Record any errors, and whether any `[sc3] row` line shows a `retry` value other than `null` (queue retries).

### 9. Clean up
The timing files are in `load/out/` (gitignored). Leave them until RESULTS.md is written. The `sc3_run` table
stays with the dev install and goes away with `forge uninstall`.

## What to write into `spikes/RESULTS.md`
```
## SC3  <YYYY-MM-DD>  <site>  result: PASS|FAIL
- measured: probe <PASS|which failed>; load <n>/600 rows, statuses <{"202":n,…}>, p95 post-to-row <n> ms
  (p50 <n>, max <n>), receive-to-row p95 <n> ms, clock offset <n> ms, duplicates <n>; seed (<weekA|synthetic>)
  214/214 rows, all posted in <n> s, first row <n> s, last row <n> s, concurrency <8|16>.
- decision: <ingest path as designed | seed in larger chunks | demo week about 150 failures>; "Load sample week"
  takes about <n> minutes (the "about N minutes" in the build-plan judge steps).
- screenshots: spikes/sc3-ingest/shots/*.png
```
