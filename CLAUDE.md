# Why Red: build manual

Codegeist 2026 entry, category Apps for Software Teams, bonus Best Teamwork Graph Integration. A Forge app on Jira:
- It tells a developer, on their own work item, whether a red CI build is their change, with proof.
- It files one Jira issue per real cause.
- It writes each cause into the Teamwork Graph.

**`docs/build-plan.md` is the source of truth** for order, ownership and acceptance. `docs/design.md` is the source of truth for behavior, copy and contracts. `docs/research.md` holds the evidence. Read the part you need, not the whole file.

**Related repos:**
- Planning repo: `/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026` (portfolio rules, `docs/10-final-ideas.md`).
- Shared kit: `/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit` (its contract is `docs/contract.md`).

## Status (keep this true)
- **2026-11-28:** kit `v0.1.0-rc1` vendored; WP-00, E1–E6, C1, S (not run), F1, F2, F4, F6, F8, D1+D2 committed locally, plus a security pass (admin-only mutations, viewer-filtered Jira links, no secret for non-admins). Renamed to Why Red; the seed-retry, work-item-key and duplicated comment-rule gaps are fixed; every app state is captured in `docs/screens/` (`static/app/scripts/screens.mjs`, 4.5:1 contrast checked). `gate:local` is green (after the 2026-11-28 polish pass: vitest 703 passed + 1 skipped in 43 files; kit check clean; 34/34 screenshots pass 4.5:1). Week A eval, rules and live Claude: precision 1.000, recall 1.000, 6/6 causes, 5/5 issues, wrong "Not yours" 0; the Claude run spent $0.0007. Details in `docs/STATUS.md`.
- **2026-11-28, later:** moved to kit `v0.1.0` (3d4614f): issue keys from `ensureIssue`, job owners plus an admin `canViewJob`, eval view rebuilt from the kit eval row (no KVS copy), eval shims replaced by the kit node runtime. Gate and both Week A evals unchanged (see "Kit v0.1.0" in `docs/STATUS.md`).
- **2026-11-28, kit v0.1.1** (d6faeef): adopted `getInstallId`, `LimitsLine atLimit="line"`, `AppShell compact`, `ErrorState align="left"` and `kitUiVitePreset({ cjsInterop: true })`; the app's own `unwrapDefault`, header CSS override and limit text are deleted. Screenshots retaken, 34/34 pass 4.5:1. See "Kit v0.1.1" in `docs/STATUS.md` for gate numbers.
- **2026-11-29, second app page polish pass** (`128afb8` to `baf42c4`): the Proof strip leads with plain counts ("Found 6 of 6 real causes, 0 wrong groupings."), with precision and recall on the help button and in "How we measured"; the loading placeholder holds its place on a first visit and on a phone; one-word code chips stay whole; the log box turns dark with the page. `gate:local` is green: vitest 711 passed + 1 skipped in 43 files, typecheck 0 errors, lint 0 warnings, build ok, kit check clean; 40/40 screenshots (20 states, light and dark) pass 4.5:1 and the 8 loading captures do not move. What still looks weak is listed under "second pass" in `docs/STATUS.md`.
- **2026-12-04, live bring-up:**
  - App id `ed386fb7-b798-4cbd-924a-a26af1f93145`. Version 3.4.0 is deployed (development environment) and installed on cg26-build.atlassian.net and on the demo site `https://one-atlas-jjei.atlassian.net` (made with `forge site provision`, Rovo on, expires 2027-03-04, SC1 project WRS).
  - SC1 admin half **passes** on one-atlas-jjei: indexed in about 2 minutes, found by word and title, click opens WRS-1. The non-admin half **passed** on 2026-12-05 (see below). cg26-build has no Rovo. SC2 **passes** (option A). SC3 **passes**.
  - Kit `v0.2.2` vendored: the lead travels in the seed payload, and the TODO(kit) workarounds are gone.
  - Seed, app page and "Send one more failure" work live (135 builds, 6 causes, 5 issues plus 1 banner, SHOP-11 to SHOP-15).
  - Five live bugs are fixed, with tests (the fifth: sample-cause comments from the scheduled flush).
  - 3.4.0 (live screens pass): merged causes leave the page (8 cards became 6), an unsorted card says its meaning once, and the first-visit placeholder holds the Connect card's place. Live captures are in `docs/screens/live/`; what is left is in `docs/STATUS.md` ("Live screens").
  - Gate: vitest 721 + 1 skipped in 45 files, typecheck and lint clean, build ok, kit check clean, forge lint no issues.
  - Details are in `docs/STATUS.md` ("Live bring-up") and `spikes/RESULTS.md`.
- **2026-12-04, design pass 3** (8b90ad1 to a13527e, deployed after 3.7.0): shell prefixes stripped before signing (the demo paste `sh: 1: tsc: command not found` matches SHOP-12; rules_hash `a64a45dc91d7d976`, Week A rules 6/6, P/R 1.000), kit `v0.2.3` with `hideTitle`, quieter cards, the hex under Details, "5 Jira issues + 1 banner", plainer proof labels, Setup's SHOP row, dated comments. Two live bugs fixed: unseed's `kvs.set(null)` and Forge SQL's hidden duplicate key. Gate: vitest 728 + 1 skipped in 45 files, typecheck and lint clean, build ok, kit check clean, forge lint no issues, mock screens 40/40. Details in `docs/STATUS.md` ("Design pass 3").
- **2026-12-04, kit v0.2.9** (b5817d7, 55da4ea; deployed 3.11.0):
  - `kit.config.json` excludes `seed/confluence` and `seed/jsm`, and forge lint is clean.
  - Unseed now clears the `SHOP-` keys of causes that live builds keep.
  - Live reload: 136 → 6 → 5 + 1, SHOP-11 to SHOP-15.
  - Gate: vitest 729 + 1 skipped in 45 files, all checks clean.
  - Details in `docs/STATUS.md` ("Kit v0.2.9").
- **2026-12-04, WP-F5 and reload resume** (ec27c49 to the tokens pin; kit v0.3.2; deployed dev 4.3.0, prod 2.2.0):
  - The sidebar works live on SHOP-1: after one expand, the collapsed row shows "Build check · Not your change".  - A Load or Remove running after a reload shows its progress at the top of the main view, and the Setup row reads "Loading…" or "Removing…".
  - The "0 failures" card is fixed (see gotchas).
  - Then kit v0.3.3 (prod 2.3.0): a queued Load says "Starting: reading the first sample builds…" (`WAITING_LABEL`), and the top progress is one slim strip (title, step text, "Step N of M", then the bar). Both were seen live at step 3 of 12.
  - Rovo: the "Why Red" agent IS deployed and listed. Rovo > Agents > All agents, searched for "Why Red", shows it with its tool "Why is my build red" and its starters (0 users). The SHOP-1 Agents picker search did not surface it, which is a platform search behavior, not a manifest defect (forge lint clean, structure matches On Notice's). No reinstall. A scripted chat with it is not proven yet: "Chat to agent" opened no input the walk could find.
  - WP-F3 (Rovo search) is built and deployed: `graph:connector` `why-red-causes`, src/graph/{documents,connector,sync}.ts, and sc.graphSync.
    - The sync is requested after each build, Load and Remove, and the five-minute sweep retries.
    - Test status: 35 graph tests pass.
    - Live status: the page shows "Connect to turn on search". The admin Connect and the Rovo Search check have not run yet.
    - Both installs run development v4 and are Up-to-date. Prod is 2.4.0.
  - Gate: vitest 824 passed + 1 skipped in 56 files, typecheck and lint clean, build ok, kit check clean, forge lint no issues.
- **2026-12-05, 4.9.0 / prod 2.5.0 and the clean-site install** (deployed `DOCUMENT_FORMAT` 3; docs ab35326 to e7dcb99):
  - Gate before the deploy: vitest 844 passed + 1 skipped in 58 files; typecheck, lint, build, kit check and forge lint clean.
  - Fresh install on cg26-clean (no Rovo) from the judge link: Get app → choose site → Install works. Load sample week took about 13 minutes (01:10 to 01:23 UTC) and gave 135 → 6 → 5 + 1, would file 39, SHOP-12 tsc (41 · 3 · 3). SHOP-1 shows "Not your change", SHOP-5 "Possibly yours", in the "Why Red" panel below Details, Development and Automation.
  - The judge guide, README, video script (about 435 words, 2:57) and submission form are final; only `<INSTALL_LINK>` and `<YOUTUBE_URL>` stay open.
  - Not run on cg26-clean, to save quota: Send one more failure, Check a log, Remove sample data.
- **2026-12-04, 4.8.0: issue security levels, Connect copy, spike cleanup** (2386229, 5b23866; deployed dev 4.8.0, no reinstall):
  - Live SHOP (team-managed) has "SHOP: Simplified Issue Security Scheme" with `levels: []`. Under 4.7.0's 404-only rule SHOP counted as closed, so the live Documents carried no keys or error lines. Now a scheme with zero levels counts as open; any level, or no levels list, does not.
  - `CONNECT_STEPS` names Atlassian Administration → Connectors → Add connector → Why Red causes → Connect.
  - The SC1 spike app (fe2a2040) is uninstalled from one-atlas-jjei (still on cg26-build); a Rovo search for "quillmarrow" no longer finds its Document.
  - Committed, NOT deployed: `DOCUMENT_FORMAT` 3, so the next deploy re-sends every cause under the zero-levels rule.
  - Gate: vitest 844 passed + 1 skipped in 58 files, all checks clean.
- **2026-12-04, 4.7.0: search privacy, part 2** (66e3e45; deployed dev 4.7.0, both installs Up-to-date, no reinstall):
  - An error line shows only when every failure carrying it came from a run of a work item in an open project (`errorLineWorkItems` in `src/graph/documents.ts`); a failure with no known project hides it.
  - Graph state holds `format` (`DOCUMENT_FORMAT`), `epoch` and `openProjects`. A format mismatch re-queues every cause (1 SQL) and raises the epoch, which lifts `updateSequenceNumber` (epoch x 1e9 + version) so the graph takes the overwrite. Bump `DOCUMENT_FORMAT` whenever what a Document may hold changes.
  - The hourly sweep re-checks the stored open projects as the app (Jira reads, 0 SQL, before its 2 SQL reads) and, if one dropped, starts a `recheckOpen` sync that re-sends every cause.
  - Live: SHOP's permission scheme grants Browse projects to `applicationRole` with no parameter, but its issue security check failed (see 4.8.0), so `open` was empty live under 4.7.0.
  - Gate: vitest 843 passed + 1 skipped in 58 files, typecheck and lint clean, build ok, kit check clean, forge lint no issues.
- **2026-12-04, 4.6.0: SQL quota, search privacy, chip** (5c63112, 6a86c1f, c15063b; deployed dev 4.6.0, both installs Up-to-date, no reinstall):
  - Forge SQL: 50,182 of the 100k free requests went in 4 days. Before, a Load cost 3,108 SQL, and every five-minute tick spent about 29 (comment flush), 3 (kit reaper) and 2 (graph sweep). That came to about 9,800 a day per site with nobody using it. After, a Load costs 2,674. An idle tick costs 1 SQL (`reap`); the flush runs only when `sc:comments-due` is set, and the migrations and sweep run hourly (`atMostEvery`). `test/seed/sqlCost.test.ts` pins these numbers.
  - Search privacy: a Document names issue keys, links and the error line only for projects open to everyone (`src/graph/openProjects.ts`). Otherwise the jira line says "Filed (open Why Red to see the issue)". The Connect card's line "searchable by everyone on this site" still holds.
  - The sidebar kind chip sits on its own line.
  - WP-F3 live: connected in admin.atlassian.com > Connectors > Add connector > "Why Red causes [development]" (named "Why Red causes"). The connector shows 6 objects, the page says "In Rovo search" and Setup says "Search in Rovo: On". Rovo Search for "tsc command not found" finds the Document (the capture stays out of the repo: it shows other apps' chats).
  - Gate: vitest 834 passed + 1 skipped in 58 files, typecheck and lint clean, build ok, kit check clean, forge lint no issues.
- **Demo note:** the demo opens the Rovo agent from Rovo > Agents > All agents > Why Red, not from the SHOP-1 Agents picker (that picker's search does not surface it; platform behavior).
- **Next:**
  - Rovo agent: prove one chat answer by hand from Agents > All agents > Why Red.
- **Go rule:**
  - Default go. The entry stops only if kill gate SC1 fails by Dec 3, or the Dec 7 rival re-read fails (build-plan, top).
  - Why Red is the portfolio's first cut at the Dec 11 checkpoint.
- **Cloud steps are unlocked:** deploy, install, variables, commits and pushes. Public posts, sign-ups and other repos are still forbidden.
- **Blocked on the owner:** nothing.
- **2026-12-05, last live checks** (no deploy, no reseed; details in `docs/STATUS.md`, "Last live checks"):
  - Hold-out load on cg26-clean **passes**: 76 → 7 → 3 + 2 (SHOP-16 to SHOP-18); Proof "New week: Found 4 of 5 real causes, 0 wrong groupings", wrong "Not your change" 0. Capture `docs/screens/live/holdout-proof.png`.
  - Owner Rovo search for "tsc" finds the SHOP-12 cause Document; its excerpt ends before the "Jira: SHOP-12" line, and its link is `/browse/SHOP-12`.
  - SC1 non-admin ("Arvind Dev") **passes**: the same search finds the Document and opens SHOP-12. Setup shows "Secret: Set", no secret, no web trigger address; the four sample-data buttons show disabled, not hidden. ONDEMO and TALLY are closed to that user, but hold no Why Red causes, so a leak was not testable. Captures `docs/screens/live/sc1-nonadmin-*.png`.
- **Week B (done 2026-12-05, prod 2.6.0):** rules frozen first (`seed/FROZEN.json`, rules_hash a64a45dc91d7d976, 01:31 UTC), then 181 runs (76 failed, 5 causes) captured in Docker by an agent that never opened `src/`, truth committed, scored once: precision 1.000, recall 0.932, 4 of 5 causes, 3 issues (expected 4), 2 banners (expected 1), wrong "Not yours" 0. Never tune on it: `test/frozen.test.ts` pins the hash, the capture times, and that no engine or AI file names Week B. The truth file was committed by Claude, not the owner.
- **Advisor review applied 2026-11-28** (build-plan section 13): honest data wording, hold-out disclosure, early Rovo shot, graph depth plus an optional read (design 6.7, WP-F9), plum accent.

## Stack
- **Runtime and Forge:**
  - Forge on Jira, runtime `nodejs22.x` (Node 22 locally via `.nvmrc`; this Mac has Node 23.6.1).
  - Modules: `webtrigger`, kit queue consumer, `scheduledTrigger`, `jira:issueContext` (UI Kit), `jira:globalPage` (Custom UI), `graph:connector`, `rovo:agent` and action.
  - Storage: Forge SQL (tables `sc_*`, kit tables `kit_*`) and KVS.
- **Code:** TypeScript everywhere. React, Atlaskit and Vite for `static/app`. Vitest and fast-check for tests.
- **AI:** Claude through the kit only (`getLlm().generateJSON`), tier `fast` (`claude-haiku-5-5`). No direct SDK calls in app code.
- **Teamwork Graph:** `@forge/teamwork-graph` 5.3.1 or later (`graph.setObjects`).

## Layout
```
manifest.yml                 lead-owned; design 3.1
src/contracts.ts             FROZEN app contract (design 11)
src/resolverContracts.ts     FROZEN UI contract (build-plan 4.1)
src/index.ts                 handler exports (build-plan 4.1 handler map), lead-owned
src/kit/                     vendored forge-agent-kit; never edit (sync-kit --check enforces it)
src/engine/                  pure rules: no Forge imports. redact, normalize, patterns, frames, signature, extract,
                             workItemKey, junit, similarity, group, kinds, issueRules, nextStep, baseline, verdict,
                             pipeline, replay, rulesHash, constants, index
src/store/                   memoryStore (tests, eval), sqlStore (Forge), migrations
src/ingest/                  webtrigger, validate, secret, ingestPayload (the single ingest path)
src/jobs/                    registry (lead), processRun, flushComments, retention, evalOnSite
src/jira/                    adf, issues (create guard), comments, baseUrl
src/graph/                   connector (onConnectionChange), documents (cause → Document), sync (outbox),
                             prOpened (optional graph read, design 6.7; a stub returning null unless WP-F9 ships)
src/ai/                      prompts (data, in rules_hash), claudeCauseAi, rulesOnlyCauseAi, sanitize, caps
src/resolvers/               verdictResolver, verdictDynamic, appResolver
src/rovo/                    whyRed;  resources/agent/prompt.md
src/seed/                    seedJob, rewriteKeys, unseed, oneMore
src/frontend/verdict.tsx     the work item sidebar (UI Kit)
static/app/                  the app page (Custom UI)
seed/                        weekA/, weekB/ payloads, *.truth.json, FROZEN.json
demo/                        sources/ (real failing repos), capture/, raw/, schedule.ts, scenarios.ts, build-seed.ts
eval/results/                eval outputs (weekA.rules.json …)
ci/                          why-red-post.sh, github-actions.yml, bitbucket-pipelines.yml
spikes/                      sc1-graph, sc2-lozenge, sc3-ingest, RESULTS.md
test/                        mirrors src/; property tests in test/engine/verdict.property.test.ts
docs/                        research, design, build-plan, video-script, judge-guide (Dec 10)
submission/                  SUBMISSION.md (YouTube and Devpost sheet) and the upload images
```

## Commands
All commands run from the repo root through `npm --prefix`. Never use a `cd … &&` chain.
```
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red" run gate:local   # typecheck, lint, test, build, kit:check
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red" run gate         # gate:local + forge lint
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red" test
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red" run eval -- --week A --ai rules
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red" run seed:build -- --week A
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red" run freeze       # lead only, Dec 6
node "/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/scripts/sync-kit.mjs" --check   # from Dec 1 only
```
- **Before the Dec 1 kit sync,** `scripts/sync-kit.mjs` does not exist and `gate:local` skips `kit:check`. Report "kit check skipped (pre-sync)". On Dec 1 the lead adds the script as a thin wrapper that calls the kit's own sync script, and puts `kit:check` back.
- **Syncing the kit (lead, Dec 1):** follow the kit's CLAUDE.md, "Releasing a kit version", with tag `v0.1.1` (now vendored): `node scripts/sync-kit.mjs --from "<kit path>" --tag <tag>`. Keep `kitUiResolve` (static/app/kitUiResolve.ts): the kit UI sits outside `static/app`, and its `@forge/bridge` import must reach `kitBridge.ts`.
- **Cloud commands** (`forge login`, `register`, `deploy`, `install`, `variables set`, `webtrigger`) need the owner unlock. The exact list is in build-plan section 11.

## The full gate (run it before claiming anything works)
1. **typecheck:** `tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.ui.json`.
2. **lint:** `eslint . --max-warnings 0`.
3. **test:** `vitest run` (unit, property, store contract, handlers, UI).
4. **build:** `npm --prefix static/app run build`.
5. **kit:check:** `node scripts/sync-kit.mjs --check` (from Dec 1; skipped before the kit sync).
6. **`forge lint`.** If it needs a login before the unlock, report "forge lint pending unlock".

**Report real numbers,** for example "vitest 412/412, typecheck 0 errors, lint 0 warnings, build ok, kit check ok, forge lint 0 issues". Never just "tests pass".

**Beyond the gate:**
- UI work also needs light and dark screenshots from the running app, judged honestly.
- Engine work also needs `npm run eval -- --week A --ai rules` with its numbers.

## Rules that never bend
1. **Contracts are frozen.** `src/contracts.ts` and `src/resolverContracts.ts` change only by the lead, who re-briefs every affected agent. `src/kit/` is never edited; a needed kit change goes to Main.
2. **AI never decides** the verdict, the kind, issue creation or evidence. An AI-only join never counts as verdict evidence. Property 2 in build-plan 5.2 enforces this.
3. **"Not your change" needs proof:** a run in the evidence table (design 4.4) with the **exact** signature. Otherwise the answer is "Possibly yours". Never red, never blame, never people's names.
4. **Week B is sacred.**
   - Nobody tuning the engine opens `seed/weekB*` or `demo/raw/weekB`.
   - After `npm run freeze` (Dec 6), changing `rules_hash` is allowed only for a crash fix, and the page and `eval/results/history.json` must say so.
   - `test/frozen.test.ts` enforces this.
5. **Order-free, event-time rules.** Every rule is a pure function of stored rows using `started_at`. A shuffle test pins this.
6. **One ingest path.** The web trigger, the seeder and "Send one more failure" all call `ingestPayload()`.
7. **Redact before storing or sending.** Store at most 4 KB of redacted excerpt per failure. The 64 KB tail lives only in the queue event.
8. **No scheduled or looping AI calls.** AI runs only inside `sc.processRun`, the seed job, or a person's paste.
9. **Copy rules (design 1.4):**
   - Plain English. Kinds use their plain names.
   - "Flaky" only as "Fails at random (flaky)" in a tooltip.
   - Evidence lines and next steps use the exact templates in design 4.4 and 4.5.
   - US English, no emojis (use `@atlaskit/icon`).
   - Sample data is "real failure logs from eight sample repos, replayed as one week" (Week A) and "a second set of real failure logs, with causes the rules had never seen" (Week B). Never "real builds" or "a real week" (design 7).
   - Accent plum `#8B3A7E` light, `#D98CC9` dark (design 1.2). Never teal.
10. **Users never see raw errors.** Use themed states from kit/ui; details go to the console.
11. **Tuning constants** in `src/engine/constants.ts` each get a comment saying why that value.
12. **Cut items stay cut** (build-plan section 1, last row).

## Agent briefs
- **Model tiers:**

  | Tier | Use for |
  |---|---|
  | `fable` | Only the hero sidebar and the collapse (WP-F7) and the final polish pass |
  | `opus` high | Engine, verdict, Forge base, graph, spikes |
  | `sonnet` | Data capture, Jira writer, AI adapters, UI screens, seeder, judge guide, CI snippets |
  | `haiku` | Mechanical edits and captures |

- **Every brief has:**
  - the goal;
  - the exact owned files from build-plan 4.2;
  - the pasted contracts;
  - the acceptance command with its expected count;
  - a 25-line reply cap;
  - the shell rules below.
- **WP-D3 (Week B) is briefed without any engine code.**

**Shell rules (paste into every brief):**
- Never `rm` a variable or a glob path.
- No `$VAR`, `$(...)` or unquoted globs in the target of `rm`, `mv`, `cp` or a `>` redirect. Spell out the absolute path.
- No `cd dir && ...` chains. Use absolute paths, `npm --prefix` and `git -C`. One simple command per Bash call.
- Create and edit files only with the Write and Edit tools. Never heredocs, `sed -i` or `cat >`.
- No `git commit`, `git push`, `forge login`, `forge deploy`, `forge install`, sign-ups or posts unless the owner unlocked that step.
- Never print secrets or read `.secrets.env`.

## Secrets
- The Claude key exists only as the encrypted Forge variable `ANTHROPIC_API_KEY` (development environment). It is not in any local file.
  - Never read, print or type it.
  - A local `npm run eval -- --ai claude` needs the key in the owner's own shell, so it is an owner action.
- The per-install ingest secret is generated in the app and stored with `kvs.setSecret`. It is never a Forge variable shared across sites.

## Known gotchas (add new ones with their root cause)
- **The `issueContext` lozenge.** Per the module docs, `dynamicProperties` "are fetched on first render, which happens when the issue context panel is first expanded". A per-issue lozenge may need one expand. SC2 decides between options A, B and C (design 1.1).
- **ECO-1679.** "Forge Rovo Connector Indexing Stuck at 0 Objects" is open with no workaround (checked 2026-11-28). SC1 is the kill gate. Pre-index the video site on Dec 13.
- **The principal type.** The `setObjects` docs use `ATLASSIAN_WORKSPACE`; Atlassian's reference connector uses `EVERYONE`. We use `ATLASSIAN_WORKSPACE`, and a non-admin found the Document with it (2026-12-05).
- **The Teamwork Graph API is a preview.**
  - The design may change, with one month's notice before GA.
  - Graph scopes need an org admin to install.
  - Connectors work only in Jira-installed apps.
  - On DELETED, Atlassian deletes the connection's data itself.
- **`updateSequenceNumber` must increase** for each new version of a Document. We use `sc_cause.version`.
- **Document is in Rovo Search and Chat; Build and Test objects are not.** Never write Build objects.
- **Graph reads run as the user only** (`asUser().requestTeamworkGraph`). A missing read scope returns an empty list, not an error, and the read API is early access (community reports, NOT CHECKED). This is why the one read (design 6.7) is optional and never changes a verdict except through stored rows.
- **Kit job steps time out at 300 s** (kit contract C10). The queue event carries only `{ jobId, step }`. AI calls outside a job step get 18 s and the fast tier only (C7), which is why the paste box uses the fast tier.
- **KVS is per installation.** The kit's global cap is per site; the real ceiling is the Console spend limit.
- **Plain free dev sites often lack Rovo.** Use `forge site provision` for test and video sites.
- **Bitbucket Pipelines gives no PR-open time,** so `main_before_pr` cannot fire there. The other evidence types still can.
- **Shallow clones** (`fetch-depth: 1`) leave `branchShas` empty. The GitHub snippet sets `fetch-depth: 0`.
- **UI tests use happy-dom, not jsdom.** jsdom 31's undici binds `zlib.createZstdDecompress` at load time (`decompress.js:78`), which Node 23.6.1 lacks, and no jsdom from 27 on supports Node 23. `static/app/src/test-support.ts` pins `matchMedia` (reduced motion on, light mode) for every UI test.
- **`@forge/bridge` throws at import outside Forge.** `static/app/src/api.ts` imports it dynamically only inside Forge; the mock backend runs when `globalThis.__bridge` is absent (`?state=empty|unconnected|error|cap`).
- **A line no pattern matches falls back** to the last non-noise line before the exit code (`extract.ts` `fallbackLine`). When every line is npm chatter it falls through to npm's debug-log trailer, whose timestamp splits one cause into one per run. That is how npm timeouts split into 14 causes until `network-named` learned "network timeout at". Check the diagnostic table when a cause's failures spread.
- **First Jira comment after a create:** the create action carries `throughEventAt` and the writer logs it with `logComment`, or the first comment repeats every failure the Bug description lists (`issueRules.ts` treats a null `lastCommentEventAt` as minus infinity).
- **Scripts with top-level await** run under tsx only as `.mts`; a `.ts` file outside the repo is compiled as CommonJS.
- **The kit's `getLlm()` outside Forge** (`npm run eval -- --ai claude`): the CLI calls `useNodeRuntime()` from `src/kit/testing/node`, which gives the kit cache, caps and trace in-memory KVS and SQL. Only the `claude` provider works there, so run it with `LLM_PROVIDER=claude`. Under vitest the kit is strict: a failed cap write throws `KitCapError` instead of logging "cap record failed".
- **`kit.getJob` is owner-only (kit v0.1.0).** Every `enqueue` from a resolver passes `{ owner: req.context.accountId }`, or `JobProgress` gets nothing back. Admin-only jobs are also viewable by any site admin through `canViewJob` (`ADMIN_JOB_TYPES` in `appResolver.ts`).
- **Atlaskit icons import plainly** (`import Icon from '@atlaskit/icon/core/...'`) because `static/app/vite.config.ts` sets `kitUiVitePreset({ cjsInterop: true })`. Without it a production build crashes with React error #130 (CommonJS default comes wrapped); dev and vitest hide it, so check with the screens script (production build), not the dev server.
- **Wall-clock tests flake on a busy machine** (checked 2026-11-28, load average 40 to 110 from other agents): the App "loads the sample week" test (mock job runs on `Date.now`) and the 50 ms pattern-linearity test in `test/engine/patterns.test.ts` fail only under heavy load and pass with `--maxWorkers=3` or when the machine is quiet. Re-run before blaming a change.
- **An empty placeholder bar holds a no-break space** (`NBSP = String.fromCharCode(0xa0)` in `PageSkeleton.tsx`). A plain space collapses, the bar gets no line box, and every empty bar loses its height (the funnel placeholder went from 58px to 36px). Editors and the Read tool show the two characters alike, and the Edit and Write tools turn a typed escape into the character itself, so it is built from its code and never typed.
- **The loading placeholder must not move the page.** A bar given words wraps like those words; the first visit draws the sample week's shape; `why-red.layout` (`layoutMemory.ts`) holds px heights for one window width. After any change to the funnel, a notice, a cause card or the rail, run the screens script: each loading capture fails the run if a block moves more than 1px when the data lands. happy-dom has no layout, so unit tests cannot catch this.
- **The theme lands after the first paint** (the kit's `AppShell` enables it in an effect). Anything on screen before that with a CSS transition on its colors fades from light to dark; the log box's Atlaskit textarea did, which is why `.sc-paste textarea` has `transition: none`.
- **Forge commands go through the wrapper:** `codegeist-2026/scripts/forge.sh "<app dir>" <args>`.
  - Never call `forge` directly, and never run `forge login`.
  - `register` takes the app name as a positional argument.
  - A change of scope needs `deploy --approve MAJOR_VERSION_RULE`, then `install --upgrade`. Before that deploy, the upgrade says "already at latest".
  - Reading a variable's value needs `--read-secret-value`. Never use it for the Claude key.
- **Custom UI needs `permissions.content.styles: [unsafe-inline]`.** Atlaskit and the kit UI set inline styles. Without the permission, the CSP blocks them and the app page renders unstyled. The console shows the cause: "Applying inline style violates ... style-src".
- **Creating or deleting a Jira project needs the `manage:jira-configuration` scope.**
  - This covers POST and DELETE `/rest/api/3/project`.
  - With `manage:jira-project` the call gets "401 Unauthorized; scope does not match".
  - The Jira v3 OpenAPI spec (`x-atlassian-oauth2-scopes`) is the place to check a route's scope.
- **No `asUser()` inside a queue consumer (a kit job step).** It gets "401 - AUTH_TYPE_UNAVAILABLE", and the kit logs only `PROXY_ERR`.
  - Anything that needs the clicker is read in the resolver before `enqueue` and travels in the job payload.
  - That is why `SeedPayload` carries `lead` (the account id `startSeed` reads) for kit v0.2 `ensureProject`.
- **Seed scope covers comments too.** The kit records seeded issues under `BRAND.seedTag` and `ensureComment` finds a parent only under the current tag. The scheduled flush passes no seeded flag, so `applyComment` treats a cause with any sample-week run as seeded (`src/jira/comments.ts`). The fake kit (`test/jira/fakeStore.ts`) scopes parents by tag the same way.
- **The build site has no Rovo.**
  - Graph writes succeed, and `getObjectByExternalId` returns the object.
  - The index status stays NOT_INDEXED, so SC1 runs on one-atlas-jjei instead.
- **Live scripts on a new site:** `scripts/live/api.mjs` (with `LIVE_SITE`) loads `/jira` first so single sign-on runs; a straight REST call gets 401. A click that opens a new tab needs `"popup": true` in a `walk.mjs` step.
- **On a site, admin and Quickstart modals can sit over the page and block clicks.** Dismiss them before scripted clicks (`scripts/live/walk.mjs`). The app iframe matches `iframe[src*='atlassian-dev.net']`.
- **Right after a deploy, the kit queue may answer 400 once.** A redeploy cleared it.
- **A new Custom UI deploy takes about a minute to reach the CDN.** Load the page once before judging a fix.
- **Jira ignores the browser's `prefers-color-scheme`;** it follows the account's theme setting. A live dark capture needs the owner's theme changed, so dark mode is checked with the mock captures in `docs/screens/`.
- **`static/app/scripts/screens.mjs` needs `NODE_PATH="/Users/arvind/Documents/Kitchen Labs/kitchenlabs/node_modules"`** to find playwright, which this repo does not install.
- **Forge KVS rejects a null value.** Clearing a key with `kvs.set(key, null)` throws, which kept "Remove sample data" retrying forever. Use `kvs.delete`.
- **Forge SQL hides the duplicate key.** It throws `code: 'SQL_EXECUTION_ERROR'`, message "Unknown SQL execution error", with `ER_DUP_ENTRY`/1062 only in `context.debug`. `isDuplicateKey` (`src/store/sqlStore.ts`) reads it there, and `test/store/sqliteClient.ts` throws that exact shape so a fake cannot hide the miss again. `db()` logs every other failed statement with its context.
- **TiDB's UPDATE counts changed rows, not matched rows.** An upsert whose UPDATE changes nothing reports 0 and falls through to the INSERT, so `upsert()` depends on the duplicate-key fallback above.
- **Never click Remove or Load while a seed or unseed job is still retrying.** A retry re-runs its whole step (unseed re-runs `removeAll`); a Remove during a seed retry left 135 builds whose issue creates all got 400 because SHOP was gone. Wait for the logs to go quiet first.
- **Jira reuses issue keys after a project is deleted, and live builds keep their causes through "Remove sample data".** A kept cause still pointed at SHOP-12, the reload skipped it, and SHOP-12 went to a different Bug. `runUnseed` clears kept causes' `SHOP-` keys (`src/seed/unseed.ts`).
- **Kit modules Why Red never calls stay out** through `kit.config.json` `exclude`. Never add scopes for them, and never pass `--no-verify`.
- **A queued processRun can outlive its run.** The kit queue can hold "Send one more failure"'s job for minutes. A Remove in between deleted the run, then `adoptingStore` reported it as inserted, and the job wrote orphan failures that kept a "0 failures" cause through the next Remove. `adoptingStore` now adopts only a run that still exists, and `removeSource` sweeps failures whose run is gone.
- **The deploy type-checks the kit UI against the root `node_modules`.** Once the UI Kit sidebar exists, `forge deploy`'s ts-loader checks all of `src`. `@forge/bridge` hoisted `@atlaskit/tokens` 1.61.0, which has no radius tokens, so the root pins 20.15.0 (the version `static/app` uses).
- **Forge SQL is metered per statement** (100k free requests a month per app). A scheduled trigger that reads SQL every five minutes costs about 290 runs a day per site, times every statement. Gate scheduled work on a KVS mark or an `atMostEvery` KVS timestamp, and pin the cost in `test/seed/sqlCost.test.ts` (`test/store/sqliteClient.ts` logs each statement). A kit request is open with Main: the kit reaper should skip `runMigrations` once migrated.
- **Graph Documents are visible to every site user** (the connector does not copy Jira permissions; the admin Connect page warns about this). Issue keys and error lines from projects that are not open to everyone stay out (`src/graph/openProjects.ts`). A team-managed project always has an issue security scheme; read its `levels` before calling it closed.
- **The Connect path moved:** admin.atlassian.com > Connectors > Add connector. In a scripted walk, dismiss the "Not now" quiz modal, pick the org with `text="Select"`, and click Connect with `nth: -1` (an SCIM "Connect" button matches first). Forge logs show nothing for a successful `onConnectionChange`; the admin Connectors list shows the object count.
- **`walk.mjs` `frameText` can read the loading placeholder,** which holds the words "Connect to turn on search". Judge the app page from the screenshot, not from the frame text.
- **`ensureIssue` returns `{ id, key }`.** Store and link the `key` ("SHOP-12"); the numeric `id` never reaches users.
- **Connectors need Rovo.** On a site without Rovo (cg26-clean), Add connector lists the site as "Not available" and Next stays off, so search cannot be turned on. The app page keeps "Connect to turn on search"; everything else works. The judge guide says so.
- **cg26-clean sends `/jira/for-you` and `/jira/projects` to the JSM "Welcome to Service Collection" onboarding.** Open the app page URL (`/jira/apps/<app id>/<env id>`) or `/browse/SHOP-n` directly in walks. In Custom UI walks, the frame selector that works is `iframe[src*='atlassian-dev.net']`; `iframe[id*=forge]` times out.
