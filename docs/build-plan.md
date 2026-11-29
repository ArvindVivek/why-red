# Same Cause: build plan

**This file is the source of truth for order, ownership and acceptance.** `docs/design.md` is the source of truth for behavior, copy and contracts. `docs/research.md` holds the evidence. When they disagree, this file wins on "who and when", design.md wins on "what".

**Dates:**
- Planned 2026-11-28.
- Build Nov 29–Dec 14. Videos Dec 15–19. Submit Dec 20–21.
- The deadline is **Dec 22, 2026, 12:00 pm PT**. Judging runs Jan 5–Feb 3, 2027.

**Go rule (planning repo `10-final-ideas.md`, section 1.4):**
- Default go. The entry stops only if:
  - **G1** fails: kill gate SC1, one graph Document in Rovo Search within 30 minutes on a fresh site, by Dec 3. If the owner unlock misses its deadline (Dec 1, 18:00), G1 slips day for day, and the entry stops if SC1 has not passed by **Dec 6** (section 11).
  - **G2** fails: the Dec 7 one-hour rival re-read shows Déjà-vu CI, ShipProof or FlakeLens now writes causes to the graph or gives an evidence-backed "Not your change".
- Same Cause is the **first cut** at the Dec 11 checkpoint.

---

## 1. Required changes: where each is applied
| # | Review change (`research/review-flake-atlas.md` section 6, plus `10-final-ideas.md` section 1.4) | Applied in |
|---|---|---|
| 1 | Run the gate first; time the Connect step | SC1 is the first spike (section 3). It records the Connect time in `spikes/RESULTS.md` |
| 2 | Narrow the claim | research.md (c); submission-form.md; README. We never say "no tool groups by cause" |
| 3 | One sentence, one user | design.md, top; README; video 0:00 |
| 4 | Real demo data; say which cause is simulated | WP-D1, WP-D3; design section 7; judge guide |
| 5 | Hold-out week and paste box | WP-D3, WP-E5, WP-F6; acceptance checks 8 and 10 |
| 6 | "Not your change" is a rule with evidence; otherwise "Possibly yours" | WP-E4 (`verdictFor`, property tests); design 4.4 |
| 7 | Issue rules by kind; outages become a banner first | WP-E3; design 4.4; acceptance check 7 |
| 8 | Verdict where the developer looks, with no hidden click | WP-F5, `jira:issueContext` with a dynamic lozenge. Chosen over `jira:issuePanel` because the panel must be added per work item by a click (INFERRED from module docs; SC2 confirms). Fallbacks B and C in design 1.1 |
| 9 | Graph: one Document per cause, `onConnectionChange`, Connect state and judge-guide screenshot | WP-F3, WP-F6 (Connect card), WP-J1 |
| 10 | Small, visible AI with two implementations | WP-F4; proof strip shows calls and cost; rules-only mode is acceptance check 9 |
| 11 | Bitbucket Pipelines as a source | WP-C1 (`ci/bitbucket-pipelines.yml`) |
| 12 | Video second half order | docs/video-script.md |
| 13 | Rename to Same Cause, check the name | research.md records the check. Re-check Marketplace and Devpost on Dec 7 (lead, 5 minutes) |
| 10-final 1.4 | Lead with the verdict and the graph; change the opening scene | Video 0:00–0:40 opens on SHOP-142. The collapse moves to 0:40 |
| Cuts (review section 7) | DevOps Builds tab, Build objects, `rovo:mcp`, LogChunks, CODEOWNERS, hours-avoided chart, "please confirm" issues, live public repo, Jenkins and Slack, the word "flaky" early | None of these appear in any work package. A cut item that shows up in a PR is rejected |

---

## 2. Milestones (dated; each gate must pass before the next wave)
| Date | Wave | Work | Gate before moving on |
|---|---|---|---|
| **Nov 29 (Sun)** | 0 | **Lead:** WP-00 scaffold and frozen contracts. **Then launch:** WP-D1 (capture Week A), WP-E1 (extract), WP-C1 (CI snippets), WP-S (spike code, written locally) | `npm run gate:local` is green on the scaffold (0 tests allowed). Until the Dec 1 kit sync, `gate:local` skips `kit:check` (the kit does not exist yet; section 5.3). `forge lint` on `spikes/*` if the CLI is installed |
| **Nov 30–Dec 2** | 1 | WP-E2 (group), WP-E3 (kinds and issues), WP-E4 (verdict), WP-D2 (schedule and Week A payloads). **Spikes SC1–SC3 run as soon as the owner unlocks** | Unit tests green with counts; `npm run seed:build -- --week A` produces `seed/weekA/payloads.json` and a truth file |
| **Dec 1** | 1 | Sync kit tag `v0.1.0` into `src/kit/` (lead). Add `scripts/sync-kit.mjs`, a thin wrapper that calls the kit's own sync script, and turn `kit:check` back on in `gate:local` | `node scripts/sync-kit.mjs --check` passes; `gate:local` now includes `kit:check` |
| **Dec 1, 18:00** | deadline | **Owner unlock deadline** (one unlock for all four entries, `10-final-ideas.md` section 8). SC1–SC3 need it | Unlocked → run SC1 that evening. Missed → G1 slips day for day with the unlock, and the entry stops if SC1 has not passed by Dec 6 (section 11) |
| **Dec 2–3** | 2 | WP-E5 (pipeline, memory store, replay, eval CLI, `rules_hash`) | `npm run eval -- --week A --ai rules` prints a full table |
| **Dec 3** | gate | **G1 kill gate due** (slips day for day if the unlock was late; hard stop Dec 6). SC1 result written into `spikes/RESULTS.md`. The lead also decides the optional graph read (WP-F9, design 6.7): go only if SC1 passed by Dec 2 | G1 pass → continue. Fail → stop the entry (section 12) |
| **Dec 4–5** | 2 | WP-E6 (tune on Week A only) | Week A precision ≥ 0.95, recall ≥ 0.90, 6/6 causes, `wrongNotYours` 0 |
| **Dec 5–7** | 3 (at risk; local code with mocks, nothing deployed) | WP-F1 (Forge base, store, ingest), WP-F2 (Jira), WP-F3 (graph), WP-F4 (AI), WP-F5 (sidebar and Rovo), WP-F6 (app page), WP-F8 (seeder and on-site eval) | Full local gate green, including `forge lint` |
| **Dec 6 (Sat), 18:00** | freeze | `npm run freeze` writes `seed/FROZEN.json` (lead). Then launch **WP-D3 (Week B capture)** as an isolated agent | `test/frozen.test.ts` passes |
| **Dec 7 (Sun)** | capture | **WP-D3 has all of Dec 7** (from the Dec 6 evening to Dec 7 23:59) to capture Week B. The owner commits `seed/weekB.truth.json` before midnight. G2 rival re-read (lead, 1 hour). Name re-check | Truth file committed; G2 result written into `spikes/RESULTS.md` |
| **Dec 8 (Mon), morning** | decide | Week B scored **once** (lead), before the deploy. Go/no-go written into `spikes/RESULTS.md` and reported to Main | Go or stop |
| **Dec 8, afternoon** | 4 | Deploy to the dev build site, install, seed Week A, Connect (owner unlock) | Acceptance checks 1–7 on the build site |
| **Dec 9** | 4 | WP-F7 hero and collapse polish (fable). Light and dark screenshots | Lead's screenshot review passes |
| **Dec 10** | 4 | On-site eval, Rovo action, Bitbucket snippet live test, WP-J1 judge guide | Acceptance checks 1–13 on the build site |
| **Dec 11** | **checkpoint** | A brand-new site, seeded by the seeder only, runs end to end | If not, apply the cut list (section 9) or stop |
| **Dec 12** | 5 | Fresh-site install test #1 from the judge guide alone (section 6) | Every step works as written |
| **Dec 13** | 5 | Fresh-site install test #2 (a second, non-admin user checks the Rovo Search result). Video site seeded and pre-indexed. Record the Rovo fallback clip | The video site is frozen from now on |
| **Dec 14** | 5 | Final polish (fable). Production deploy and install link (owner unlock). Rival re-read #2. Gate | `npm run gate` green; install link works on a third site |
| Dec 15–19 | video | Record per `docs/video-script.md`; owner approves | Under 4:30 |
| Dec 20–21 | submit | Paste from `docs/submission-form.md` | Devpost confirmation saved |

**Why at-risk work starts before Dec 7:**
- The owner said build capacity is not a limit (`10-final-ideas.md` 1.4, 2026-11-28).
- The engine and capture work need no site, and the engine is what the Dec 8 go/no-go (after the Week B score) rests on.
- If the entry stops, nothing has been deployed, and the only loss is agent time.

**Why Week B is scored on Dec 8, not Dec 7:** one evening is not enough to build five new failing setups and capture at least 70 real failures honestly. WP-D3 gets the Dec 6 evening plus all of Dec 7, and the single scoring run happens on Dec 8 before the deploy. The minimum stays at 70 failures across 5 causes.

---

## 3. Spikes and kill gates (WP-S; opus; code is local, running needs the owner unlock)
Each spike is a minimal Forge app in its own folder. The spike agent writes the code and the exact steps on Nov 29. The lead runs them once the owner unlocks. Results go into `spikes/RESULTS.md`, using this template:
```
## SCn  date  site  result: PASS|FAIL
- measured: …
- decision: …
- screenshots: spikes/scn-*/shots/*.png
```

| Spike | Folder | Question | Pass condition | If it fails |
|---|---|---|---|---|
| **SC1 graph (kill gate G1)** | `spikes/sc1-graph/` | Does one `atlassian:document` written with `graph.setObjects` appear in **Rovo Search** within 30 minutes on a fresh site after Connect? Which principal type works (`ATLASSIAN_WORKSPACE` or `EVERYONE`)? Does `associations.set` take an object or an array? Does `resource:` work for icons, or are https URLs needed? Which delete function exists? How long does the Connect step take, clicked as a judge would? | The Document is found by its title and by a word in its text, by the admin **and** a second non-admin user, within 30 minutes. Clicking it opens the Jira work item it links to | Retry once on a second fresh site (ECO-1679 is flaky by report). Fails twice → **stop the entry** (section 12) |
| **SC2 lozenge** | `spikes/sc2-lozenge/` | Does an `issueContext` `dynamicProperties` lozenge appear on the collapsed section before any expand? After one expand? Per issue? How fast does it update after the data changes? Is a read-only Forge custom field (fallback B) visible in Details without a click? | Record what shows, and when, for options A and B | Pick B; if B also needs a click, pick C. Update design 1.1 and video shot 1 the same day |
| **SC3 ingest** | `spikes/sc3-ingest/` | Can the web trigger take 200 posts per minute with a 64 KB `logTail` and push each to the queue? What is the p95 from post to `sc_run` row? Does a 128 KB body cap behave? How fast can the seeder push 214 runs (time to the first verdict)? | p95 ≤ 60 s (research B6); 214 runs seeded in ≤ 8 minutes (B8 needs ≤ 10 minutes to first verdict) | Seed in larger chunks; lower the demo week size to about 150 failures; record the change |

**Owner-unlock commands to run the spikes** (the lead runs them; never an agent without the unlock):
```
npm install -g @forge/cli                       # local only, no unlock needed
forge login                                     # owner, once
forge register --name "Same Cause SC1"          # in spikes/sc1-graph
forge deploy -e development                     # in each spike folder
forge install --site <build-site>.atlassian.net --product jira -e development
# then the admin Connect click: admin.atlassian.com → Apps → Site → Connected apps → Same Cause SC1 → Connections → Connect
```

---

## 4. Work packages
**Rules for every package:**
- **Fixed file ownership.** A package owns exactly the files listed. It needs another file → it reports the need in its reply and does not edit it.
- **Frozen contracts.** `src/contracts.ts` (design section 11) and `src/resolverContracts.ts` (section 4.1 below) are frozen at WP-00. No package edits them; the lead alone changes them and re-briefs.
- **The lead owns the seams** for the whole build: `manifest.yml`, `src/index.ts`, `src/jobs/registry.ts`, `package.json`, `src/contracts.ts`, `src/resolverContracts.ts`, `src/engine/index.ts` after WP-E5, `src/kit/**` (synced, never edited).
- **Reply cap:** 25 lines. The reply gives the files changed, the acceptance command and its real output counts, and any needs.

**Every brief includes these shell rules verbatim:**
```
- Never rm a variable or a glob path.
- No $VAR, $(...) or unquoted globs in the target of rm, mv, cp or a > redirect. Spell out the absolute path.
- No "cd dir && ..." chains. Use absolute paths, npm --prefix and git -C. One simple command per Bash call.
- Create and edit files only with the Write and Edit tools. Never heredocs, sed -i or cat >.
- No git commit, git push, forge login, forge deploy, forge install, sign-ups or posts.
- Never print secrets or read .secrets.env.
- US English, plain language, no emojis.
```

The repo root is `R=/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause`. Briefs write it out in full; never use a shell variable.

### 4.1 Frozen resolver contract (`src/resolverContracts.ts`, written by WP-00)
```ts
import type { Cause, CauseKind, PatternClass, Verdict } from './contracts';
export interface CauseCard {
  id: string; title: string; titleSource: 'ai' | 'rules'; kind: CauseKind; kindLabel: string; kindMeaning: string;
  kindEvidence: string; failureCount: number; repoCount: number; dayCount: number;
  jira: { key: string; url: string } | { banner: true } | { cardOnly: true };
  search: 'synced' | 'waiting' | 'error';
  searchVersion: number;           // graph_synced_version; shown as "Searchable in Rovo · version {n}" (design 6)
  joins: { signatureHash: string; errorLine: string; joinedBy: 'exact' | 'fail_together' | 'ai'; reason: string }[];
  runTileIds: string[];            // one per red build in this cause, for the collapse animation
  simulated: boolean;
}
export interface Overview {
  counts: { redBuilds: number; causes: number; issues: number; banners: number; perTest: number };
  banner: { causeId: string; text: string; simulated: boolean } | null;
  causes: CauseCard[];              // ranked by failureCount * repoCount, descending
  connection: { connected: boolean; name?: string; synced: number; total: number; lastSyncAt?: string };
  evals: { weekA: EvalView | null; weekB: EvalView | null };
  ai: { mode: 'ai' | 'rules'; calls: number; costUsd: number };
  hasSampleData: boolean; source: 'weekA' | 'weekB' | 'live' | 'none';
}
export interface EvalView { precision: number; recall: number; causesFound: number; causesTotal: number;
  wrongNotYours: number; notYoursCoverage: number; rulesHash: string; frozen: boolean; ranAt: string; onSite: boolean;
  perCause: { trueCause: string; predicted: string; failures: number; purity: number }[] }
export interface CheckLogResult { errorLine: string; patternClass: PatternClass; signatureHash: string;
  match: { causeId: string; title: string } | null; aiTitle: string | null; note: string }
export interface SetupView { isAdmin: boolean; webtriggerUrl: string; secretMasked: string;
  projectKey: string | null; issueTypeName: string | null; aiMode: 'ai' | 'rules' }
export interface VerdictView {
  state: 'none' | 'ready';
  verdict?: Verdict['verdict']; headline?: string; evidenceText?: string; evidenceRunUrl?: string | null;
  causes?: { title: string; kindLabel: string; kindMeaning: string; jiraKey: string | null; jiraUrl: string | null; evidenceText: string }[];
  nextStep?: string; checkedRunId?: string; checkedAt?: string;
}
// App resolver functions (src/resolvers/appResolver.ts), called from static/app with @forge/bridge invoke():
//   getOverview(): Overview
//   checkLog({ text }): CheckLogResult                       // ≤ 64 KB; no Jira writes
//   getSetup(): SetupView
//   revealSecret(): { secret: string }                      // admin only
//   rotateSecret(): { secretMasked: string }                // admin only
//   saveSettings({ projectKey, issueTypeName, aiMode }): SetupView   // admin only
//   sendTestPost(): { ok: boolean; message: string }
//   startSeed({ week: 'A' | 'B' }): { jobId: string }
//   removeSample(): { jobId: string }
//   sendOneMore(): { ok: boolean; message: string }
//   rescore({ week: 'A' | 'B' }): { jobId: string } | { allowed: false }
//   plus kit.getJob and kit.limits through registerKitResolvers(resolver)
// Verdict resolver (src/resolvers/verdictResolver.ts): getVerdict({ issueKey }): VerdictView
```

**Handler map (written into `src/index.ts` by WP-00; each package exports exactly these names):**

| Manifest handler | Export | File (owner) |
|---|---|---|
| `index.ingest` | `ingest` | `src/ingest/webtrigger.ts` (F1) |
| `index.flushComments` | `flushComments` | `src/jobs/flushComments.ts` (F2) |
| `index.retention` | `retention` | `src/jobs/retention.ts` (F1) |
| `index.verdictResolver` | `verdictResolver` | `src/resolvers/verdictResolver.ts` (F5) |
| `index.verdictDynamic` | `verdictDynamic` | `src/resolvers/verdictDynamic.ts` (F5) |
| `index.appResolver` | `appResolver` | `src/resolvers/appResolver.ts` (F6) |
| `index.onConnectionChange` | `onConnectionChange` | `src/graph/connector.ts` (F3) |
| `index.whyRed` | `whyRed` | `src/rovo/whyRed.ts` (F5) |
| `index.jobConsumer`, `index.reaperTrigger`, `index.installTrigger` | re-exported from `src/kit` | kit |

**Job registration (`src/jobs/registry.ts`, lead).** It imports and calls these:
- `registerProcessRun()` from `src/jobs/processRun.ts` (F1).
- `registerGraphSync()` from `src/graph/sync.ts` (F3).
- `registerSeedJobs()` from `src/seed/seedJob.ts` (F8).
- `registerEvalOnSite()` from `src/jobs/evalOnSite.ts` (F8).

Each function calls the kit's `defineJob` with the job types in design 3.3.

### 4.2 Packages
| ID | Tier | Goal | Owns (exact files; all under the repo root) | Inputs and contracts | Acceptance command (expected) | Depends on |
|---|---|---|---|---|---|---|
| **WP-00** | lead (Fable main session) | Scaffold and freeze contracts | `package.json`, `tsconfig.json`, `tsconfig.ui.json`, `vitest.config.ts`, `eslint.config.js`, `.gitignore`, `.nvmrc` (22), `manifest.yml` (design 3.1), `src/index.ts`, `src/jobs/registry.ts` (stubs), `src/contracts.ts` (design 11, verbatim), `src/resolverContracts.ts` (4.1), `src/engine/constants.ts` (start values from design 4.3–4.4, each with a "why" comment), `src/engine/index.ts` (stub barrel), `src/ai/prompts.ts` (design 5 prompt texts and schemas, exported as data), `src/graph/prOpened.ts` (stub: `prOpenedFromGraph(issueKey, branch, prNumber): Promise<string \| null>` returns `null`; design 6.7). **Not on Nov 29:** `scripts/sync-kit.mjs`. The kit does not exist yet, so `gate:local` runs `typecheck → lint → test → build` only. On Dec 1 the lead adds `scripts/sync-kit.mjs` as a thin wrapper that calls the kit's own sync script, and adds `kit:check` back to `gate:local` | design.md 3.1, 5, 11 | `npm run gate:local` → typecheck 0 errors, lint 0 warnings, vitest 0 tests (passWithNoTests); kit check skipped until Dec 1 | none |
| **WP-S** | opus high | Spike apps SC1–SC3, with exact run steps | `spikes/sc1-graph/**`, `spikes/sc2-lozenge/**`, `spikes/sc3-ingest/**`, `spikes/RESULTS.md` (template only) | Section 3; design 6.1 (verified API facts) and 3.1 | `forge lint` in each folder exits 0 (if the CLI is installed; otherwise `npx tsc --noEmit` in each folder) | WP-00 |
| **WP-D1** | sonnet medium (uses Docker) | Real logs for Week A | `demo/sources/ts-shop/**` (tsc on 26.04, a 14-test SQLite fixture race, a 50 ms timing test), `demo/sources/py-billing/**` (a real pytest regression commit plus its fix commit), `demo/sources/infra/**` (unreachable registry; a stub registry that returns 429, labeled simulated), `demo/capture/capture.mjs`, `demo/raw/weekA/<cause>/<n>.log` and `.meta.json` (true cause id, job, image, exit code) | design 7, Week A table. Every log is captured output, never hand-typed. The meta file records the true cause **at capture time** | `node demo/capture/capture.mjs --week A --check` → per-cause log counts: tsc ≥ 30, npm timeout ≥ 25, docker 429 ≥ 10, fixture race ≥ 60 (spread over 14 tests), timing ≥ 15, regression ≥ 12, plus ≥ 60 passing-run stubs | WP-00 |
| **WP-D2** | sonnet medium | Week A timeline and payloads | `demo/schedule.ts`, `demo/scenarios.ts`, `demo/build-seed.ts`, `seed/weekA/payloads.json`, `seed/weekA.truth.json`, `test/seed/weekA-shape.test.ts` | `IngestPayload` (contracts.ts). The scenario list in 4.3 must be encoded exactly. Truth comes from `.meta.json`, never from the engine | `npm run seed:build -- --week A` and `npx vitest run test/seed` → all green; payload count printed | WP-D1 |
| **WP-E1** | opus high | Extract: redact, normalize, patterns, frames, signature, work item key | `src/engine/redact.ts`, `src/engine/normalize.ts`, `src/engine/patterns.ts`, `src/engine/frames.ts`, `src/engine/signature.ts`, `src/engine/extract.ts`, `src/engine/workItemKey.ts`, `src/engine/junit.ts`, `test/engine/redact.test.ts`, `test/engine/normalize.test.ts`, `test/engine/extract.test.ts`, `test/engine/workItemKey.test.ts` | design 4.1–4.2; contracts `ExtractedFailure`, `PatternClass`. Redaction runs first. The test name is not in the hash | `npx vitest run test/engine/redact.test.ts test/engine/normalize.test.ts test/engine/extract.test.ts test/engine/workItemKey.test.ts` → ≥ 60 tests green. Must include: every secret form in 4.1 is redacted; two `tsc` logs from different repos and timestamps give one signature; 14 fixture-race tests give one signature; an empty log gives class `other` | WP-00 |
| **WP-E2** | opus high | Grouping | `src/engine/similarity.ts`, `src/engine/group.ts`, `test/engine/group.test.ts` | design 4.3; constants from `constants.ts` (read only) | `npx vitest run test/engine/group.test.ts` → ≥ 25 green, including: AI-joined pairs are recorded with `joined_by: 'ai'`; rules-only leaves borderline pairs separate; incompatible classes never merge by fail-together | WP-00 |
| **WP-E3** | opus high | Kinds, issue rules, next step, per-test baseline | `src/engine/kinds.ts`, `src/engine/issueRules.ts`, `src/engine/nextStep.ts`, `src/engine/baseline.ts`, `test/engine/kinds.test.ts`, `test/engine/issueRules.test.ts`, `test/engine/nextStep.test.ts`, `test/engine/baseline.test.ts` | design 4.4–4.6 (tables are the spec; template strings are copied exactly) | `npx vitest run test/engine/kinds.test.ts test/engine/issueRules.test.ts test/engine/nextStep.test.ts test/engine/baseline.test.ts` → ≥ 45 green, including: an outage on 1 day → banner and no issue; on 3 days → one issue; comments never closer than 30 minutes of event time; shuffled input order gives the same actions | WP-00 |
| **WP-E4** | opus **high** | The verdict rule | `src/engine/verdict.ts`, `test/engine/verdict.test.ts`, `test/engine/verdict.property.test.ts` | design 4.4, verdict table and fallbacks. Add `fast-check` as a devDependency through the lead | `npx vitest run test/engine/verdict` → ≥ 30 example tests plus the 5 properties in section 5.2, 1,000 runs each, all green | WP-00 |
| **WP-E5** | opus high | Pipeline, memory store, replay, eval CLI, freeze | `src/engine/pipeline.ts`, `src/engine/replay.ts`, `src/engine/rulesHash.ts`, `src/store/memoryStore.ts`, `src/eval/score.ts`, `src/eval/cli.ts`, `src/eval/freeze.ts`, `test/engine/pipeline.test.ts`, `test/store/storeContract.ts` (the shared store contract suite; F1 reuses it read-only), `test/store/memoryStore.test.ts`, `test/eval/score.test.ts`, `test/frozen.test.ts`, `eval/results/.gitkeep` | design 3 (design rules), 4.6, 8; `Store`, `processRun`, `replay` signatures | `npm run eval -- --week A --ai rules` prints the metrics table and writes `eval/results/weekA.rules.json`; `npx vitest run test/engine/pipeline.test.ts test/store test/eval test/frozen.test.ts` → ≥ 25 green, including: replaying Week A in reverse order gives identical causes, actions and verdicts | E1–E4, D2 |
| **WP-E6** | opus high | Tune on Week A only | `src/engine/constants.ts`, `src/engine/patterns.ts` (ownership moves here after E5 merges) | `eval/results/weekA.*.json`. **Never reads `seed/weekB*` or `demo/raw/weekB`** (the brief says so, and the lead checks the agent's tool log) | `npm run eval -- --week A --ai rules` → precision ≥ 0.95, recall ≥ 0.90, causes 6/6, `wrongNotYours` 0; full unit suite still green | E5 |
| **WP-D3** | sonnet medium, **isolated** | Week B hold-out | `demo/sources/weekB/**`, `demo/raw/weekB/**`, `seed/weekB/payloads.json`, `seed/weekB.truth.json` | The brief gives only: design 7 Week B causes, `IngestPayload`, and how to run `demo/build-seed.ts --week B` (read-only use). **The brief never includes engine code, patterns or constants, and tells the agent not to open `src/`.** The truth file is committed (by the owner) before scoring | `npm run seed:build -- --week B` exits 0; `npx vitest run test/seed` green; ≥ 70 failures, 5 causes. Time box: Dec 6 18:00 to Dec 7 23:59. Scored by the lead on Dec 8 morning | freeze (Dec 6) |
| **WP-F1** | opus high | Forge base: SQL store, ingest, processRun, retention | `src/store/migrations.ts`, `src/store/sqlStore.ts`, `src/ingest/webtrigger.ts`, `src/ingest/validate.ts`, `src/ingest/secret.ts`, `src/ingest/ingestPayload.ts`, `src/jobs/processRun.ts`, `src/jobs/retention.ts`, `test/store/sqlStore.test.ts` (runs E5's `test/store/storeContract.ts`, read-only), `test/ingest/*.test.ts`, `test/jobs/processRun.test.ts` | design 3.2–3.3, 9 (ingest auth and limits); `Store`; kit `defineJob`, `enqueue`, `runMigrations`. `ingestPayload(p, source)` is the one path for web trigger, seeder and "send one more". It runs `processRun` in a job, or inline when called from the seed job | `npx vitest run test/store test/ingest test/jobs/processRun.test.ts` → ≥ 40 green, including 401, 413, 429, duplicate idempotency key → 409 with no second row, unknown fields dropped, constant-time compare used | E5, kit v0.1.0 |
| **WP-F2** | sonnet medium | Jira writer and the comment flush | `src/jira/adf.ts`, `src/jira/issues.ts`, `src/jira/comments.ts`, `src/jira/baseUrl.ts`, `src/jobs/flushComments.ts`, `test/jira/*.test.ts` | design 3.3 (create guard), 4.4 (Bug description, labels, comment text), `IssueAction` | `npx vitest run test/jira` → ≥ 20 green, including the create guard under two concurrent claims (one create) and adopt-by-label | E3 |
| **WP-F3** | opus high | Teamwork Graph connector and sync | `src/graph/connector.ts`, `src/graph/documents.ts`, `src/graph/sync.ts`, `test/graph/*.test.ts` | design 6 in full; the SC1 results (principal type, association shape, delete function) | `npx vitest run test/graph` → ≥ 20 green, including: no connection → nothing sent and causes stay queued; batches of at most 100; rejected objects logged and retried; DELETED resets sync; text ≤ 2,000 characters and contains no excerpt | E5; SC1 |
| **WP-F4** | sonnet medium | CauseAI implementations | `src/ai/claudeCauseAi.ts`, `src/ai/rulesOnlyCauseAi.ts`, `src/ai/sanitize.ts`, `src/ai/caps.ts` (the app's hourly pair cap and per-user paste cap), `src/ai/index.ts`, `test/ai/*.test.ts` | design 5; `src/ai/prompts.ts` (read only); kit `getLlm().generateJSON` | `npx vitest run test/ai` → ≥ 20 green, with a fake LLM: every failure reason falls back to rules; URLs, mentions and newlines are rejected; the cache key is order-independent for pairs | WP-00, kit |
| **WP-F5** | sonnet medium | Work item sidebar and Rovo | `src/frontend/verdict.tsx` (UI Kit), `src/resolvers/verdictResolver.ts`, `src/resolvers/verdictDynamic.ts`, `src/rovo/whyRed.ts`, `resources/agent/prompt.md`, `test/resolvers/verdict*.test.ts`, `test/rovo/whyRed.test.ts` | design 1.1, 1.3, 1.4, 9 (permission checks); `VerdictView`; the SC2 result decides option A, B or C. `getVerdict` calls `prOpenedFromGraph` from `src/graph/prOpened.ts` (WP-00 stub, read-only for F5; design 6.7) when the run has a PR number but no `pr_opened_at`, before building the view. If it returns a time: `store.setPrOpenedAt`, recompute with `verdictFor`, `putVerdict`, then build the view (tested with a mocked `prOpenedFromGraph`) | `npx vitest run test/resolvers test/rovo` → ≥ 15 green, including: the Rovo answer text equals the panel's `evidenceText` for the same run; the browse check denies a user without access | E5, SC2 |
| **WP-F6** | sonnet medium | App page (everything except the collapse animation) | `static/app/package.json`, `static/app/vite.config.ts`, `static/app/index.html`, `static/app/src/main.tsx`, `static/app/src/App.tsx`, `static/app/src/api.ts`, `static/app/src/components/{CountStrip,OutageBanner,CauseList,CauseCard,PasteBox,ProofStrip,SetupPanel,ConnectCard,CiSnippets,SampleData}.tsx`, `static/app/src/theme.ts`, `src/resolvers/appResolver.ts`, `test/resolvers/appResolver.test.ts`, `static/app/src/**/*.test.tsx` | design 1.2, 1.4; `Overview` and the other types in 4.1; kit/ui via the `@kit/ui` alias. Leave a `<CollapseSlot />` placeholder that renders the cause list statically | `npm --prefix static/app run build` ok; `npx vitest run test/resolvers/appResolver.test.ts` and the UI tests → ≥ 25 green; light and dark screenshots from `npm --prefix static/app run preview` with mock data | E5, F4 (types only) |
| **WP-F7** | **fable** | Hero and collapse polish | `static/app/src/components/Collapse.tsx`, `static/app/src/motion.ts`; after F5 and F6 merge, a copy and spacing pass on `src/frontend/verdict.tsx` and `static/app/src/components/CauseCard.tsx` (ownership moves) | design 1.1 expanded panel, 1.2 item 3, 2; `CauseCard.runTileIds` | A 2.5 s FLIP collapse at devicePixelRatio, reduced-motion cross-fade, counters tick; screenshots and a screen recording on the build site; the lead's honest review | F5, F6, deploy |
| **WP-F8** | sonnet medium | Seeder, sample controls, on-site eval | `src/seed/seedJob.ts`, `src/seed/rewriteKeys.ts`, `src/seed/unseed.ts`, `src/seed/oneMore.ts`, `src/jobs/evalOnSite.ts`, `test/seed/seedJob.test.ts`, `test/seed/rewriteKeys.test.ts`, `test/seed/unseed.test.ts`, `test/seed/oneMore.test.ts`, `test/jobs/evalOnSite.test.ts` (never `test/seed/weekA-shape.test.ts`, which is WP-D2's) | design 3.3 (`sc.seed`, `sc.unseed`, `sc.evalOnSite`), 7, 8; kit `ensureProject`, `ensureIssue`, `withSeedTag`, `removeAll`, `runEval`, `lastEval`, `canRerun` | `npx vitest run test/seed/seedJob.test.ts test/seed/rewriteKeys.test.ts test/seed/unseed.test.ts test/seed/oneMore.test.ts test/jobs/evalOnSite.test.ts` → ≥ 15 green, including: a second load is a no-op; branch keys are rewritten to real keys; "one more" adds one comment action and no create; unseed removes only `weekA` and `weekB` rows | F1, F2, F3 |
| **WP-F9** (optional) | opus high | The one graph read (design 6.7): PR-open time from the work item's linked pull request, for Bitbucket runs | `src/graph/prOpened.ts` (replaces the WP-00 stub), `test/graph/prOpened.test.ts`. The lead adds the two read scopes to `manifest.yml`; F5's `verdictResolver.ts` already calls `prOpenedFromGraph` | design 6.7; `Store.setPrOpenedAt`; the one-hour query check result in `spikes/RESULTS.md` | `npx vitest run test/graph/prOpened.test.ts` → ≥ 10 green, including: branch mismatch stores nothing; empty result, error and 2 s timeout leave the verdict unchanged; a found time can turn `possibly_yours` into `not_yours` only through `verdictFor` on stored rows | Go decided Dec 3 (SC1 passed by Dec 2); F5 |
| **WP-C1** | sonnet low | CI snippets and the post script | `ci/same-cause-post.sh`, `ci/github-actions.yml`, `ci/bitbucket-pipelines.yml`, `test/ci/payload.test.ts` | `IngestPayload`; GitHub `github.event.pull_request.created_at` for `prOpenedAt`; `git rev-list --max-count=50 origin/<default>..HEAD` for `branchShas`; tail 64 KB; `curl --fail -H "X-Same-Cause-Secret: …"`. Bitbucket sends no `prOpenedAt` | `npx vitest run test/ci` → the script's JSON output validates against the contract for both CIs (run with fake env vars) | WP-00 |
| **WP-J1** | sonnet medium | Judge guide | `docs/judge-guide.md`, `docs/shots/*.png` (captured by the lead) | Section 7 outline; SC1 Connect timing and screenshots | The lead follows it on a fresh site (section 6) | Dec 10 |

### 4.3 Scenarios WP-D2 must encode (the hero and the video depend on them)
All times are UTC on the sample week's days 1–5. Run ids are 4400–4650. Repos: `shop-web`, `shop-api` and `cart` (ts-shop source); `billing`, `invoices` and `ledger` (py-billing source); `infra-tools` and `deploy-scripts` (infra source).

| Id | Scenario | Exact facts |
|---|---|---|
| S1 (hero) | The runner image changes on day 3 at 09:30 from `ubuntu-24.04` to `ubuntu-26.04` | Main run **4412** of `shop-web` fails at **09:58** with `tsc: command not found`. PR for **SHOP-142** (branch `feature/SHOP-142-coupon-field`) is opened at **10:05**. Its run **4419** fails at **10:12** with the same signature. Expected verdict: `not_yours`, `main_before_pr`, linked to run 4412. The `tsc` cause gets Bug **SHOP-201** at its 3rd failure |
| S2 | SHOP-150's branch really breaks `billing` | Branch `feature/SHOP-150-tax-rounding` has commit **9f3e1c2**. Its run fails at **11:40** on day 3 with a pytest `AssertionError` seen nowhere else. Expected: `possibly_yours`, "First failed on your commit 9f3e1c2 at 11:40". Truth: `introducedByBranch: true` |
| S3 | That commit merges to main on day 4 at 09:00 | Main `billing` fails twice or more → a `code_regression` Bug naming 9f3e1c2. Branch SHOP-155 (based on the new main, with its own commit) fails with the same signature → `not_yours`, `main_before_run`. The regression is **not hidden** |
| S4 | Fixed on day 5 at 10:00 by commit **c4d5e6f** | Main passes → cause `fixed`. Branch SHOP-157, still on the old base, fails → `not_yours` with "Fixed on main at commit c4d5e6f. Update your branch from main, then rerun." |
| S5 | npm registry timeouts on days 1, 2 and 4 | Outage kind, a banner each day, and one Bug on day 4 (3rd separate day) |
| S6 | Docker Hub 429 on day 2 only (simulated) | Banner only, with "Simulated for the demo". No issue |
| S7 | The shared fixture race | 14 tests across `shop-api` and `cart` on days 1–5. The same sha both passes and fails → `recurring_flaky`, one Bug on day 2 |
| S8 | The timing test | It fails on days 2 and 4 → one Bug on day 4 |
| S9 | "Send one more failure" | The next `tsc` failure at day 5 10:40 on SHOP-160 → one comment on SHOP-201 and no new issue |

**Target totals:** about 214 red builds, 6 causes, 5 issues and 1 banner, against about 41 for one issue per test. The truth file is final and the page shows the real counts; these targets steer the capture only.

---

## 5. Test plan
### 5.1 Layers
| Layer | Where | What |
|---|---|---|
| Unit (pure engine) | `test/engine/**` | Every rule table row in design 4.4–4.5 has at least one example test. Template strings are asserted exactly |
| Property | `test/engine/verdict.property.test.ts`, `test/engine/pipeline.test.ts` | Section 5.2 |
| Store | `test/store/**` | `memoryStore` and `sqlStore` pass the **same** contract suite (`test/store/storeContract.ts`, shared by both test files, owned by WP-E5, which needs it on Dec 2–3; WP-F1 starts Dec 5 and imports it read-only. A needed change goes through the lead) |
| Forge handlers | `test/ingest`, `test/jira`, `test/graph`, `test/resolvers`, `test/rovo`, `test/seed` | `@forge/*` mocked with `vi.mock`. Assert requests sent, never real calls |
| UI | `static/app/src/**/*.test.tsx` | Testing Library: empty, loading, error, cap-reached and not-connected states render the design 1.2 copy; no raw error text ever renders |
| Eval | `npm run eval` | Section 8 |
| Live | Section 6 checklist | On the build site and on fresh sites |

### 5.2 Properties (fast-check, 1,000 runs each)
1. **No proof, no clearing.** `not_yours` is returned only if, for every failing signature of R, there is a run E meeting one row of the evidence table with the **exact** signature.
2. **AI never clears.** Marking every join as `ai` never turns `possibly_yours` into `not_yours`.
3. **Order-free.** Shuffling the input runs never changes the verdict, the evidence type or the evidence run.
4. **Branch-own commits.** If R's branch's own commits include the first bad sha of a `code_regression`, R is never `not_yours` for that cause.
5. **Monotone safety.** Adding runs that are not valid evidence (later main runs that contain R's shas, same-branch runs, other-repo runs of a code kind) never changes `possibly_yours` into `not_yours`.

### 5.3 The full gate (exact scripts in `package.json`)
- `gate:local` = `typecheck` → `lint` → `test` → `build` → `kit:check`.
  - **Nov 29 to Dec 1:** `kit:check` is left out of `gate:local`, because the kit is released Nov 30 and synced Dec 1. The lead adds `scripts/sync-kit.mjs` (a thin wrapper that calls the kit's own sync script) and puts `kit:check` back on Dec 1. Report "kit check skipped (pre-sync)" until then.
  - `typecheck`: `tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.ui.json`.
  - `lint`: `eslint . --max-warnings 0`.
  - `test`: `vitest run`.
  - `build`: `npm --prefix static/app run build`.
  - `kit:check`: `node scripts/sync-kit.mjs --check`.
- `gate` = `gate:local` then `forge lint`.
- Report the real numbers, for example "vitest 412/412, typecheck 0 errors, lint 0 warnings, build ok, kit check ok, forge lint 0 issues". `forge lint` probably runs offline (INFERRED); if it needs a login before the unlock, report "forge lint pending unlock".

---

## 6. Acceptance checks and the fresh-site install test
**The 13 acceptance checks** (numbers referenced in design.md; check 13 is the clean-up check):
1. Install from the link on a brand-new site and follow the judge guide alone. The first verdict is visible within 10 minutes (research B8).
2. "Load sample week" ends with the counts strip matching `seed/weekA.truth.json` `expected`, for example 214 → 6 → 5 issues and 1 banner, versus the per-test count.
3. SHOP-142 shows "Not your change" with "Also failed on main at 09:58 (run 4412), before your PR was opened." Run 4412 is a working link.
4. SHOP-150 shows "Possibly yours" with "First failed on your commit 9f3e1c2 at 11:40."
5. The `billing` regression has its own Bug naming 9f3e1c2. SHOP-157 shows the "Fixed on main at commit c4d5e6f" next step.
6. "Send one more failure" adds exactly one comment to SHOP-201 within one flush (at most 5 minutes) and creates no issue.
7. The Docker Hub 429 cause is a banner with no issue. The npm cause has exactly one Bug.
8. The paste box, given a Week B log, returns the error line, class and signature in under 5 s and writes nothing to Jira (checked by comparing issue counts).
9. With AI set to "Rules only", checks 2–7 still pass. Titles show "title by rules". `kit_ai_call` gets no new rows.
10. The proof strip's Week A and Week B numbers equal `eval/results/*.json` exactly, and `wrongNotYours` is 0. "Re-score on this site" reproduces them.
11. After Connect, Rovo Search "tsc" finds "Global tsc missing on the Ubuntu 26.04 runner" within 30 minutes for a non-admin user, and opening it lands on SHOP-201. Disconnect, then Reconnect: all Documents come back.
12. The Rovo action `why-is-my-build-red` for SHOP-142 returns text identical to the panel's evidence line.
13. (Clean-up) "Remove sample data" leaves no SHOP issues, no `sc_*` sample rows and no sample graph Documents. The Settings line reads "0 causes in Teamwork Graph".

**Fresh-site install test (Dec 12 and Dec 13):**
1. Use a site that has never had the app, created by the owner (`forge site provision` gives Rovo, per the kit gotcha).
2. A tester who did not build the app (a fresh sonnet agent driving the browser, with the owner's OK, or the owner) follows `docs/judge-guide.md` word for word and writes down every point of confusion.
3. Run checks 1–13 and record pass or fail with screenshots in light and dark.
4. Every unclear step gets fixed in the guide or the product the same day.
5. The second run on Dec 13 also checks that a second, non-admin user sees the sidebar verdict and the Rovo Search result.

---

## 7. Judge guide outline (`docs/judge-guide.md`, WP-J1)
1. **What it does,** in two sentences, plus the one-line rule: "We say 'Not your change' only with proof."
2. **Install** (the link). This needs a site admin; the Teamwork Graph scopes need an org admin (VERIFIED, research). Time: about 2 minutes.
3. **Load the sample week:** Apps → Same Cause → "Load sample week". It takes about N minutes (from SC3); watch the progress bar.
4. **The developer's view:** open SHOP-142, then SHOP-150. What to look for.
5. **Turn on search, once:** the exact Connect click path with a screenshot, about M minutes (from SC1). Then wait for indexing (up to 30 minutes). What to type in Rovo Search ("tsc"). The Rovo Chat questions to ask ("What is breaking our builds this week?" and "Which causes touch SHOP-142?"). The "version {n}" on each card, and how the regression's Document changes to "Fixed on main" (design 6). Whether the app reads the graph (design 6.7) or writes only, said plainly.
6. **See it work live:** "Send one more failure" → the comment on SHOP-201.
7. **Try your own log:** the paste box.
8. **The proof:** what the Week A and Week B numbers mean, how Week B was kept unseen (the freeze hash and the isolated capture), and "Re-score on this site". Say the limit too: "We chose the hold-out causes; the rules were frozen before any of its logs existed."
9. **Rules only:** flip AI off and see that everything still works.
10. **Real data and the one simulated cause:** Week A is "real failure logs from eight sample repos, replayed as one week", and Week B is "a second set of real failure logs, with causes the rules had never seen". The repos were built to fail for the demo and run locally in Docker; `demo/schedule.ts` places the runs on the timeline. The one simulated cause is the Docker Hub 429.
11. **What is sent to Anthropic,** and what is not (design 9).
12. **Use it with your own CI:** the GitHub Actions and Bitbucket Pipelines snippets.
13. **Clean up:** "Remove sample data".
14. **Known limits:** shallow clones lose the `main_before_run` rule; Bitbucket has no PR-open time; the preview graph API; indexing time.

---

## 8. Eval plan
- **Sets:** Week A (tuning) and Week B (hold-out). Their makeup is in design 7, the metrics and targets in design 8.
- **Runs:**
  1. During the build: `npm run eval -- --week A --ai rules` after every engine change (cheap, offline).
  2. Dec 5: also `--ai claude`, run by the lead after the owner unlock, because it spends tokens; about $0.01.
  3. Dec 6 18:00: freeze. WP-D3 captures Week B through Dec 7.
  4. Dec 8 morning, before the deploy: Week B scored **once**, with both `--ai rules` and `--ai claude`. The result is published as it comes out. **No retuning after this.** A bug fix that changes `rules_hash` after the freeze is allowed only for a crash. The page then shows the new hash, the Week B number re-scored, and the note "re-scored after a bug fix on <date>", with the old number kept in `eval/results/history.json`.
- **Baselines:** exact signature only, and per test. Both are printed in the same table, so the gain from fail-together and AI is visible.
- **Reported in the submission:** Week B precision, recall, causes found, `wrongNotYours` and coverage, with the hash.

---

## 9. Cut list (in this order, only when a date slips)
1. The Rovo agent and action. Native Rovo Search and Chat over the Documents stay, because they are the bonus.
2. The live Bitbucket snippet test (keep the snippet file, marked "not yet tested live").
3. Collapse animation polish (keep a plain cross-fade).
4. The "Fixed on main" next-step hint (the S4 scenario stays in the data; the next step falls back to the regression line).
5. Fallback B for the lozenge (go straight to C).

**Never cut:** Week B and its freeze, the paste box, the verdict rule and its property tests, the seeder, the judge guide, the graph connector with `onConnectionChange` and the Connect card, the proof strip, rules-only mode, and the video.

**At the Dec 11 checkpoint,** if checks 1–7 do not pass on a fresh site, the whole entry is the portfolio's first cut (`10-final-ideas.md` section 4). Main decides.

---

## 10. Risk table
| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| ECO-1679: Documents never index | Medium (open bug, no workaround, VERIFIED 2026-11-28) | Fatal for the bonus | SC1 kill gate by Dec 3; retry on a second site; pre-index the video site on Dec 13 and record a fallback clip | Lead |
| `dynamicProperties` lozenge needs one expand | High (docs say it is fetched on first expand) | The hero is one click weaker | SC2; fallbacks B and C; the video shows whatever is true | F5 |
| Déjà-vu CI adds an evidence-backed verdict or graph writes before Dec 22 | Low to medium | The core claim weakens | Re-read on Dec 7 and Dec 14; our narrow claim is the proof rule plus the hold-out plus graph Documents | Lead |
| ShipProof publishes a hold-out score | Medium | One differentiator weakens | Our hold-out is frozen by hash and captured by an isolated agent; say so | Lead |
| FlakeLens adds grouping | Medium | More crowding | Lead with the verdict, not the grouping | Lead |
| The Teamwork Graph bonus is crowded (about 10 connector repos, none for CI; research c) | High | We may not win the bonus | The judge sees our Document in Rovo Search linked to real work items, plus the full lifecycle | Lead |
| The preview graph API changes before or during judging | Low (one month's notice promised) | Sync breaks | Pin `@forge/teamwork-graph`; leave the app untouched after submission except for fixes | Lead |
| Principal type (`ATLASSIAN_WORKSPACE` vs `EVERYONE`) | Medium | Non-admins see nothing | SC1 tests both with a non-admin user | F3 |
| Real logs are hard to make (26.04 image, registry timeouts) | Medium | Data slips | D1 starts Nov 29; Docker is available locally (VERIFIED: `/usr/local/bin/docker`) | D1 |
| Week B scores below target | Medium | A weaker proof number | Publish it honestly; the target is a goal, not a promise | Lead |
| Seeding is slow on a judge site | Medium | A bad first 10 minutes | SC3 timing; chunked seeding with a progress bar | F8 |
| Org admin needed for graph scopes | Certain (VERIFIED) | Judges without org admin cannot connect | The judge guide says it up front; demo sites have it (Atlassian staff, 2026-11-11, per `research/marketplace-bonus.md`) | J1 |
| Forge SQL or queue limits during seeding | Low | Seeding fails | Payload stays in SQL per the kit (C10); chunks of 25 | F1 |
| Claude spend | Low | Cost | Kit caps, app caps, Console spend limit, no loops; about $0.003 per load (INFERRED) | F4 |
| Same Cause is the first cut | Real | The entry is not submitted | Engine and data work finish by Dec 7 (Week B scored Dec 8 morning); the Forge wave is parallel; the checkpoint is honest | Main |

---

## 11. Owner unlock needed (exact commands; agents never run these without it)
**Deadline: Dec 1, 18:00** (one unlock date for all four entries, `10-final-ideas.md` section 8). SC1–SC3 need it, and so do the packages that wait on them: WP-F3 needs the SC1 result and WP-F5 needs the SC2 result.

**If the deadline is missed:**
- G1 (due Dec 3) slips day for day with the unlock. For example, an unlock on Dec 2 at noon moves G1 to Dec 4.
- WP-F3 and WP-F5 slip with it. Engine, data and the other Forge packages keep going on mocks.
- **If SC1 has not passed by Dec 6, the entry stops** (section 12). There is no further slip.
- The optional graph read (WP-F9) is dropped if SC1 did not pass by Dec 2.

1. **Lift the no-cloud rule** for Forge login, deploy and install to our own test sites (planning repo, section 8, item 1).
2. `forge login` once in a terminal (owner's API token).
3. In the repo root:
   ```
   forge register --name "Same Cause"
   forge variables set --environment development --encrypt ANTHROPIC_API_KEY <key from .secrets.env, typed by the owner>
   forge deploy -e development
   forge install --site <build-site>.atlassian.net --product jira -e development
   forge install --upgrade --site <build-site>.atlassian.net --product jira -e development   # after scope changes
   forge webtrigger                                                       # prints the ingest URL for the CI snippets
   ```
4. **The admin Connect click** on each site: Atlassian Administration → Apps → Site → Connected apps → Same Cause → Connections → Connect. Needs an org admin. Browser access for the agent, or the owner does it (about 2 minutes).
5. **Browser checks** of Rovo Search and Chat as the admin and as a second non-admin user (SC1 and check 11).
6. **Fresh sites** for SC1 (×2 if retried), the fresh-site tests (Dec 12 and 13) and the video site: `forge site provision` or the developer site sign-up.
7. **Production:**
   ```
   forge variables set --environment production --encrypt ANTHROPIC_API_KEY <key>
   forge deploy -e production
   ```
   Then create the install link in the developer console (Distribution → Sharing).
8. **Commits and pushes.** Agents never commit; the owner (or the lead, with the owner's OK) commits in logical groups.
9. **Devpost and YouTube:** the video upload and the submission (Dec 15–21).

**Local, no unlock needed:** `npm install -g @forge/cli` (Node 22 via `.nvmrc`; this Mac has Node 23.6.1, VERIFIED), Docker capture, all unit tests and evals with `--ai rules`.

---

## 12. If the entry stops (G1 or G2 fails)
- The lead writes the reason into `spikes/RESULTS.md` and tells Main.
- Nothing has been deployed except spike apps. Uninstall them: `forge uninstall` (owner unlock).
- The engine code stays in the repo and is not submitted.
- No one needs to decide anything else (`10-final-ideas.md` 1.4).

---

## 13. Advisor review applied (2026-11-28)
Source: planning repo `docs/11-build-readiness-review.md`, section 6 (verdict: ready with changes) and section 1.1.

| # | Change | Where it landed |
|---|---|---|
| 1 | Honest data wording: "real failure logs from eight sample repos, replayed as one week" and "a second set of real failure logs, with causes the rules had never seen" | video-script 0:52–1:20 and 3:00–3:25; design 7 (the fixed wording, used everywhere); judge guide item 10 (section 7); README sample-data row |
| 2 | Hold-out disclosure: "We chose the hold-out causes; the rules were frozen before any of its logs existed." | design 8 (proof strip copy) and 1.2 rail item 2; video 3:00–3:25 shot; judge guide item 8; research "Why ours wins" item 4; submission-form Eval |
| 3 | A 5-second Rovo Search shot before 1:00 | video-script 0:47–0:52 (the hover is now 0:40–0:47), caption "Every cause is in the Teamwork Graph."; the 3:45 beat is kept; design 6.5 item 10 |
| 4 | Graph depth beyond "we write documents" | research "The Teamwork Graph bonus field" (Vouch writes `atlassian:document` through `graph:connector` and reads the graph, VERIFIED from its code); design 6 depth table (work item links, versioned updates with a "Status" line and "version {n}" on each card, removal with sample data); `CauseCard.searchVersion` (4.1); optional read in design 6.7 and WP-F9, decided Dec 3, with `Store.setPrOpenedAt` (design 11) and a WP-00 stub so no contract changes later. If it does not ship, the submission says "writes only" (submission-form) |
| 5 | ShipProof's verdict cell and headline | research feature table ("Partly …") and ShipProof teardown (headline, issue panel) |
| 6 | `test/store/storeContract.ts` to WP-E5; exact WP-F8 test files | 4.2 (WP-E5, WP-F1, WP-F8) and 5.1 |
| 7 | `kit:check` skipped until the Dec 1 sync; `scripts/sync-kit.mjs` is a thin wrapper added Dec 1 | Section 2 (Nov 29 and Dec 1 rows), WP-00, 5.3; CLAUDE.md commands and gate |
| 8 | "12" acceptance checks corrected to 13 | Section 6 heading; Dec 10 row now runs checks 1–13 |
| 9 | Unlock deadline Dec 1 18:00 and the missed-deadline rule | Top (go rule), section 2 (new Dec 1 18:00 row, Dec 3 row), section 11; CLAUDE.md status |
| 10 | Week B capture gets all of Dec 7; scored Dec 8 before the deploy | Section 2 (Dec 7 and Dec 8 rows plus the reason), WP-D3, section 8; README and CLAUDE.md. The 70-failure minimum is kept, not lowered |
| 11 | Accent off teal | design 1.2 Visual (plum `#8B3A7E` / `#D98CC9`, contrast measured) and design 10 |

**Declined:** none.

**Kit contract change requests:** none. Every change is inside this repo; the frozen kit contract (`10-final-ideas.md` section 5) is untouched. The app contracts changed here (`CauseCard.searchVersion`, `Store.setPrOpenedAt`) are app-owned and are frozen at WP-00 on Nov 29, before any agent builds against them.

**Still open (NOT CHECKED):** the graph read's field name and scopes, whether Bitbucket pull requests appear in the graph, and whether the early-access read API works from a production install link. WP-F9 ships only if all three are confirmed.
