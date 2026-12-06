# Status (2026-12-04, after design pass 3 and kit v0.2.3)

## Gate
`npm run gate` exits 0 (2026-12-04):
- **typecheck:** 0 errors (`tsconfig.json` and `tsconfig.ui.json`).
- **lint:** `eslint . --max-warnings 0` passes with 0 warnings.
- **test:** vitest 728 passed and 1 skipped in 45 files (721 after the live screens pass; design pass 3 and the two live bug fixes added seven). The skip is the post-freeze branch of `test/frozen.test.ts`, because `seed/FROZEN.json` does not exist yet.
- **build:** `static/app` builds. Vite warns about chunk size, which is not an error.
- **kit check:** clean (`scripts/sync-kit.mjs --check`, kit `v0.2.3`, commit 4089a68).
- **mock screens:** 40/40 pass 4.5:1; no loading capture moves.
- **forge lint:** No issues found. It also warns: "Could not perform some linting actions for PermissionLinter due to unhandled error 'Unknown product'". That warning is a CLI message; it is not one of our issues.

## Last live checks (2026-12-05, no deploy, no reseed)
1. **Hold-out load on cg26-clean: PASS.** The "Load hold-out week" started by the cut-off session had finished. The page (owner, light) shows "Hold-out week": 76 red builds → 7 causes → 3 Jira issues + 2 banners (SHOP-16 to SHOP-18), "would file 15". Proof: sample week "Found 6 of 6 real causes, 0 wrong groupings"; new week "Found 4 of 5 real causes, 0 wrong groupings"; wrong "Not your change" 0; AI 0 calls, $0.000. This matches the judge guide (section 5) and `eval/results/weekB.rules.json` (3 issues, 2 banners). No logs were needed. Capture: `docs/screens/live/holdout-proof.png`.
2. **Rovo search as the owner on one-atlas-jjei: PASS, with a note.** One search for "tsc" lists the Document "Build fails: tsc command not found in build script" second, after WRS-1. Its excerpt stops at "Seen: 41 failures in 3 repos on 3 days, first 2026-11-18…", before the "Jira: SHOP-12" line, so the key is not visible in the result itself. The result links to `/browse/SHOP-12` (read from the same Document in check 3). The owner's capture stays out of the repo: its sidebar shows other apps' chats.
3. **SC1 non-admin check as "Arvind Dev" (`/rest/api/3/myself`), one-atlas-jjei: PASS, with a note.**
   - One search for "tsc" lists the Why Red Document (a "Why Red causes" filter chip shows too). Its link is `/browse/SHOP-12`; clicking it lands on SHOP-12. So principal `ATLASSIAN_WORKSPACE` reaches a non-admin, and the SC1 kill gate passes in full.
   - The old SC1 spike Document on WRS is gone (its app was uninstalled, 4.8.0), so the check used the SHOP-12 cause Document.
   - Hidden projects: the owner sees DEAL, ONDEMO, SEC, SECFIX, SHOP, TALLY, WRS; the test user sees DEAL, SEC, SECFIX, SHOP, WRS. ONDEMO and TALLY are closed to them, but no Why Red cause comes from either, so a leak could not be tested without new builds (SQL quota). By design such a cause would still be found (title, kind, counts are visible to every site user), but without issue keys, links or the error line; `test/graph/documents.test.ts` and `openProjects.test.ts` cover that.
   - Setup: "Secret: Set" with no value, and the snippet shows only `${{ secrets.WHY_RED_URL }}` and `${{ secrets.WHY_RED_SECRET }}`, with "Only a Jira admin can see the address and secret." No web trigger address is in the frame text.
   - Note: the four sample-data buttons (Load sample week, Load hold-out week, Send one more failure, Remove sample data) are shown but disabled (`disabled` = true, checked in the DOM), with "Only a Jira admin can load or remove sample data." They are not hidden. Copy snippet stays enabled.
   - Captures: `docs/screens/live/sc1-nonadmin-search.png`, `sc1-nonadmin-open-SHOP-12.png`, `sc1-nonadmin-setup-ci.png`, `sc1-nonadmin-setup-sample-data.png` (a tooltip covers part of the last two buttons).

## Live bring-up (2026-12-04)
**The app:**
- App id `ed386fb7-b798-4cbd-924a-a26af1f93145`, development environment.
- Version 3.4.0 is deployed (development; minor versions upgrade installs on their own) and installed on cg26-build.atlassian.net and on the demo site `https://one-atlas-jjei.atlassian.net` (from `forge site provision`, Rovo Search and Ask Rovo on, expires 2027-03-04).
- 3.1.0 vendored kit v0.2.2; 3.2.0 fixed the seed-scope comment bug (bug 5 below).

**Spikes** (`spikes/RESULTS.md`):
- SC1 on one-atlas-jjei: admin half **passes**. Written 08:22:48Z, `INDEXED` by 08:25:01Z; found by word and by title; the click opens WRS-1. The non-admin check **passed** on 2026-12-05 (see "Last live checks"). On cg26-build (no Rovo) it stayed `NOT_INDEXED` through 08:30:38Z.
- SC2 **passes** with option A.
- SC3 **passes**: 600 of 600 rows, post to row p95 411 ms.

**Flows checked live:**
- "Load sample week" fills the app page: 135 red builds, 6 causes, 5 Jira issues and 1 banner (8 causes before 3.3.0, which left merged causes off).
- The seed creates the SHOP project with 10 sample work items, plus 5 Bugs (SHOP-11 to SHOP-15) with 1 comment each.
- "Send one more failure" moves the count to 136.
- None of these runs logged an error.
- The work item sidebar is WP-F5. It is not built and not in the manifest yet, so it was not checked.

**Bugs found live and fixed:**
1. **The app page rendered unstyled.** The Custom UI CSP blocked inline styles. The fix is `permissions.content.styles: [unsafe-inline]`, pinned in `test/scaffold.test.ts`.
2. **The seed failed at step 1.** The kit's `ensureProject` called `asUser` inside a queue consumer, which gets 401 AUTH_TYPE_UNAVAILABLE. Fixed first in the app, now by kit v0.2.0: `ensureProject` takes the lead's account id, which `startSeed` reads and `SeedPayload.lead` carries (`src/wiring.ts`, `src/seed/seedJob.ts`, `test/seed/seedStart.test.ts`).
3. **A failed seed could never start again.** Its idempotency key stuck, and the kit's duplicate check missed Forge SQL's error shape. Kit v0.2.x fixes both (finished or failed keys retire; `isDuplicateKeyError` reads `context.debug`), so the app's `enqueueSeed`, `sc:seed:last` and `seed2:` workaround is removed.
4. **Project create returned 401 "scope does not match".** POST and DELETE `/rest/api/3/project` need `manage:jira-configuration`, not `manage:jira-project`. The manifest is fixed and the scope is pinned in `test/scaffold.test.ts`.
5. **"Send one more failure" never got its Jira comment.** From 08:21Z the scheduled flush logged `seed: ensureComment parent "sc-cause-…" is not a recorded issue or request` every 5 minutes. `makeFlushComments` (`src/jobs/flushComments.ts:47`) passes no seeded flag, so `applyComment` called `ensureComment` outside the seed tag, where the seeded parent issue is not recorded. Now a cause with any sample-week run counts as seeded (`src/jira/comments.ts`). The fake kit scopes parents by tag like the kit, which made `test/seed/oneMore.test.ts` fail before the fix; two unit tests in `test/jira/comments.test.ts` pin both sides. Checked live after the 3.2.0 deploy: the 09:26:18Z flush posted "1 more failure from this cause since 10:40: run 4631 (cart, SHOP-10)" on SHOP-12, and no error was logged.

**Kit bugs reported to the lead** (the first two are fixed in kit v0.2.x; the TypeError's cause is still unproven and was not rechecked after v0.2.2's log hardening). The kit was not edited.
- `asUser` in `ensureProject` fails inside a job.
- `isDuplicateKeyError` (`src/kit/internal/sql.ts:5-11`) misses the duplicate details, which sit at `context.debug.code: 'ER_DUP_ENTRY'`.
- Each job retry also logs a wrapper TypeError ("byteLength ... undefined"). Its cause is unproven.

**Eval:**
- The Week A rules eval is unchanged.
- `--ai claude` was not re-run. The key lives only as the encrypted Forge variable `ANTHROPIC_API_KEY`, and this session may not read it. The owner can run the eval locally with the key in their shell; the 2026-11-28 Claude result above still stands.

**Week A eval** (rules_hash `a64a45dc91d7d976` since the shell-prefix fix, 135 red builds; the rules column is rerun on it, the Claude column is from `72d4eacf2f53373b` and its file still carries that hash, so a Claude rerun is an owner action):

| Measure | Rules only | Claude (live, once) |
|---|---|---|
| Precision | 1.000 | 1.000 |
| Recall | 1.000 | 1.000 |
| Causes found | 6 of 6 | 6 of 6 |
| Issues filed | 5 of 5 expected | 5 of 5 |
| Banners | 1 of 1 expected | 1 of 1 |
| Wrong "Not yours" | 0 | 0 |
| "Not yours" found | 0.868 | 0.868 |
| AI | 0 calls | 9 billed model calls (18 AI answers), $0.0007 |
| Exact-signature baseline | recall 0.539, 4 of 6 causes | same |
| One-issue-per-test baseline | 39 issues | same |

Results: `eval/results/weekA.rules.json` and `eval/results/weekA.claude.json`. The Claude run (rerun on kit v0.1.0) used the real kit `getLlm()` in plain Node through the kit node runtime, with `--max-usd 0.10`; it logged no "cap record failed".

## Kit v0.2.9 and the reload key bug (2026-12-04, deployed 3.10.0 and 3.11.0)
- **Kit v0.2.9 (5649cb0) vendored** (b5817d7). `kit.config.json` leaves out `seed/confluence` and `seed/jsm`, which Why Red never calls, so forge lint's scope checks pass with no new scopes ("No issues found"). It brings `hideTitle`, first-call migrations (logged live: `kit_v4_job_progress_done`, `kit_v4_job_progress_total`), JobProgress "Step 1 of N" with a bar, and `KitHttpError.status`.
- **Live bug: after a Remove and Load, the tsc card linked the wrong issue and only 4 Bugs were filed.**
  - Root cause: "Send one more failure" stores a live build, and unseed keeps live rows, so the tsc cause survived the removal still keyed SHOP-12.
  - The sample project was deleted, so the reload skipped that cause (it already had a key), and Jira handed SHOP-12 to the deadline Bug.
  - Fix (55da4ea, `src/seed/unseed.ts`): unseed clears every kept cause's `SHOP-` key with `setJiraKey(id, null, 'failed')`, so the next load files it again. The new test failed before the fix ("expected 'SHOP-12' to be null").
- **Checked live on 3.11.0:**
  - JobProgress was read about 5 s into both the removal and the load.
  - The Remove left 1 build, 1 cause and 0 issues. The Load filed SHOP-11 to SHOP-15, with SHOP-12 as tsc.
  - The page shows 136 → 6 → 5 + 1.
  - The one WARN in the logs is the kit failing to delete a comment whose issue was already gone with the project. It is harmless.
- **Gate:** vitest 729 + 1 skipped in 45 files, typecheck and lint clean, build ok, kit check clean, forge lint no issues. Week A rules is unchanged: 6/6, P/R 1.000.
- **Left:**
  - The kept tsc card still shows "42 failures · 3 repos · 3 days" while only 1 build remains after a Remove.
  - "Send one more failure" cannot be repeated after Remove and reload: its live run persists. Fixing that means removing the live run, which needs a Store contract change (lead).
  - JobProgress has an unexplained blank band above the step line.

## Design pass 3 (2026-12-04, deployed after 3.7.0)
Lead review of live 03 and 07. Each fix, with its commit:
1. **Check a log said "New cause" for `sh: 1: tsc: command not found`** (the demo paste). The stored signature came from `scripts/build.sh: line 6: tsc: …`. The engine now strips shell prefixes (`sh: 1:`, `/bin/sh: line N:`, `<path>: line N:`) before signing (8b90ad1), so the paste matches SHOP-12. rules_hash `a64a45dc91d7d976`; Week A rules stays 6/6, precision and recall 1.000.
2. **Two "Why Red" titles:** kit v0.2.3 vendored (ed4f54d); `AppShell hideTitle` leaves only Jira's title.
3. **"Waiting for Connect" on every card:** the per-card search line shows only once connected ("In search").
4. **Fingerprint hex in the Check a log result:** moved into a collapsed "Details" row.
5. **Funnel "1 banner":** now "5 Jira issues + 1 banner" with a help tip (an outside-service cause gets a banner, not an issue).
6. **Jargon:** "Sample week (rules tuned on it)" and "New week (rules never saw it)"; the tooltips keep the detail.
7. **Setup said "Jira project: Not set yet" while SHOP existed.** Root cause: the seed files into its own SHOP project and never sets the site's project setting, which the row read. The row now says "Sample issues go to SHOP. Yours: not set yet" (f6eb819).
8. **Comment "since 10:51":** now "since Nov 18, 10:51 UTC" (bed485b).

**Two live bugs found while reseeding, root-caused from the logs and fixed with tests:**
- **Remove sample data never finished.** Forge KVS rejects a null value; unseed called `kvs.set(key, null)`. It calls `kvs.delete` now (2833cee).
- **The seed failed at step 1 on a reload (and at step 8 earlier).** Forge SQL throws `SQL_EXECUTION_ERROR` "Unknown SQL execution error" and keeps `ER_DUP_ENTRY`/1062 only in `context.debug`, so `isDuplicateKey` (`src/store/sqlStore.ts`) missed it and duplicate-tolerant writes threw. It reads `context.debug` now, and the sqlite fake throws Forge's shape (four tests failed without the fix) (e24c874). The step-1 case is proven from the logged context; the step-8 case was logged without context and is inferred to be the same path.

**Checked live on one-atlas-jjei after a clean remove and reload:** 135 red builds, 6 causes, 5 Jira issues + 1 banner, SHOP-11 to SHOP-15 (SHOP-12 is the tsc cause); the paste matches SHOP-12; comments carry the date and UTC; no WARN or ERROR logged during the load. Screens 03, 07, 09, 10 and 12 are recaptured (a13527e).

**Left:**
- "Load sample week" stays clickable while an unseed job is still retrying; clicking it then races the removal.
- The frozen `src/resolverContracts.ts:7` comment still says "Searchable in Rovo · version {n}" (lead-owned).
- The live page showed no top-of-page outage banner in the final state; only the "Banner only" Docker card.

## Live screens (2026-12-04, version 3.4.0)
Captured on one-atlas-jjei at devicePixelRatio 2 (2800x2000), light theme, in `docs/screens/live/` (01 to 12): the loading placeholder, the loaded page and two scrolls, the Sample data controls, two "Check a log" results, the SHOP-12 Bug and its comment, and the Rovo search hit. Gate after the fixes: vitest 721 passed + 1 skipped in 45 files, typecheck and lint clean, build ok, kit check clean; the mock screens run flagged nothing and no loading capture moved.

**Fixed in 3.3.0 to 3.4.0:**
- Merged causes showed as cards with 0 failures and counted in the funnel (8 causes). They are left off now: 135 → 6 causes → 5 issues + 1 banner.
- An unsorted cause card said its meaning twice.
- On a first visit the log box jumped down by the Connect card's height when the data landed. The placeholder now holds a Connect-shaped card, and Setup's placeholder drops the search row when not connected.

**Left (judged, not fixed then; design pass 3 above fixed the first five and the jargon, except the `sc-cause-c-…` label):**
- Two "Why Red" headings: Jira's page title and the kit `AppShell` title (a kit request).
- "Waiting for Connect" on every card is noisy until graph sync (WP-F3) ships.
- Setup says "Jira project and issue type: Not set yet" while SHOP issues exist (the sample uses its own project).
- Check a log says "New cause" for `sh: 1: tsc: command not found`: the stored signature comes from `scripts/build.sh: line 6: …`. Honest, but the demo must paste the stored line to show a match.
- The Jira comment says "since 10:51" with no date or time zone, and the Bug shows the label `sc-cause-c-…`.
- "Tuning week (A)" and the fingerprint hex are mild jargon.
- Rovo shows only the SC1 spike document (WP-F3 not built); there is no issue panel (WP-F5 not built).
- Live dark mode, empty and error states are not capturable without changing the owner's theme or removing data; the mock captures cover them and pass 4.5:1.
- Contrast is fine in every live shot; only the disabled Check button is low (disabled controls are exempt).

## Work packages done (one local commit each, no remote)
| WP | What | Tests at commit |
|---|---|---|
| WP-00 | scaffold, frozen contracts, brand, gate scripts | gate green |
| WP-E1 | redact, normalize, patterns, frames, signature, extract (plus a security fix: JUnit fields redacted, bounded patterns, 100 KB line under 50 ms) | engine green |
| WP-E2 | grouping (exact, fail-together, text, AI) | engine green |
| WP-E3 | kinds, issue rules, per-test baseline | engine green |
| WP-E4 | verdict, next steps, 5 fast-check properties at 1,000 runs each | 267/267 engine |
| WP-C1 | CI post script, GitHub and Bitbucket snippets | green |
| WP-S | SC1 graph, SC2 lozenge and SC3 ingest spike apps, written but **not run** | lint clean |
| WP-F4 | Claude CauseAI with rules fallback, sanitizer, cost caps (offline tests only) | 98 AI tests |
| WP-F2 | Jira writer: create guard, ADF, comments, flush job (fake kit and store) | 55 Jira tests |
| WP-F6 | app page against mocks, app resolver, light, dark and narrow screenshots in `static/app/shots/` | 54 UI and resolver tests |
| WP-E5 | pipeline, replay, memory store (20-test store contract), rules hash, eval CLI | 559 suite |
| WP-D1+D2 | Week A capture (real Docker logs), schedule, scenarios S1–S9, seed and truth | 16 seed tests |
| WP-E6 | npm timeout grouping fix: Week A went from 5/6 to 6/6 causes | 579 suite |
| Kit sync (`83b0878`) | vendor kit `v0.1.0-rc1`, real `@kit/ui` with a mock-mode bridge, `kit:check` back in the gate | gate green |
| WP-F1 (`610058f`) | SQL store, ingest web trigger, `sc.processRun`, retention. Carries the four F1 findings: verdicts recomputed after a create, `logComment` moves `lastCommentEventAt`, stale `creating` claims reclaimed after 10 minutes, atomic SQL AI counter | gate green |
| WP-F8 (`6d01c90`) | seeder (Week A and B, remove, one more) and on-site eval | gate green |
| Security (`f3ef704`) | admin-only sample actions with a themed `KitUserError`, stable `unseed:<generation>` key, Jira links filtered by what the viewer can open | 678 + 1 skipped |
| Eval Claude mode (`594101a`) | `--ai claude` through the kit `getLlm()` with Forge stand-ins and a spend guard; live Week A run | 682 + 1 skipped |
| Mock numbers (`c9fd4f4`) | the mock page reads counts, scores and the AI line from the committed eval JSON | 683 + 1 skipped |
| Secret (`db238f8`) | a non-admin never gets the ingest secret or the web trigger address, only `hasSecret` ("Set" or "Not set") | 684 + 1 skipped |
| Rename (`033d68a`) | Same Cause is now Why Red (slug `why-red`): brand, manifest, packages, UI copy, CI script and env names, docs, CLAUDE.md paths | 684 + 1 skipped |
| Seed retry (`9a7c4b9`) | a retried seed step (attempt > 1) reprocesses runs a crashed try stored but never processed | 687 + 1 skipped |
| Work item key (`fc7b38d`) | UTF-8, SHA-256, CVE-2024 and other standard names are never read as Jira keys | 689 + 1 skipped |
| Comment rule (`8f90005`) | `pendingComment` in `engine/issueRules` is the one 30-minute rule for the issue rules and the flush job | 691 + 1 skipped |
| Screens (`cee45a4`) | `static/app/scripts/screens.mjs`: 15 mock states, light and dark, 2x, into `docs/screens/`, with a 4.5:1 contrast check (30 of 30 pass) | 691 + 1 skipped |
| App page polish (`36099fc`, `dafc170`, `1fa3a66`, `c100e5b`, `eb86d8e`) | the ten review items (see "App page polish" below); 17 mock states, light and dark, retaken (34 of 34 pass 4.5:1) | 703 + 1 skipped |
| App page polish, second pass (`128afb8`, `1492dbf`, `b8f490c`, `a2ce5df`, `63a2c14`, `dc4a80a`, `baf42c4`) | plain-count Proof lines, a placeholder that holds its place on a first visit and on a phone, whole code chips, the log box in dark mode (see "second pass" below); 20 mock states, light and dark, retaken (40 of 40 pass 4.5:1) | 711 + 1 skipped |

## Security review (2026-11-28)
- **Every mutation in the app resolver is admin-only:** `revealSecret`, `rotateSecret`, `saveSettings`, `sendTestPost`, `startSeed`, `removeSample`, `sendOneMore` and `rescore`. A non-admin gets the themed "Only a Jira admin can do this." The page disables those buttons with a tooltip.
- **Issue data is filtered by the caller:** `getOverview` links only the Jira issues the caller can open (`asUser` issue check). Every viewer still sees the cause cards, which are site CI data.
- **`getSetup`:** a non-admin gets no secret value and no web trigger address, only `hasSecret`. The wiring no longer reads the value for a non-admin, and `setupFrom` drops both as a second guard.
- **`checkLog`** is read-only, open to any user, returns no Jira keys, and its AI use is capped at 20 per user per day.
- The kit's own resolvers (`kit.limits`, job progress) are kit-owned and were not changed.

## Blocked
- Nothing on the owner. (Earlier: the SC1 non-admin check waited on a second user; it ran on 2026-12-05, see "Last live checks".)

## Next
1. WP-F5 (sidebar, option A) and WP-F3 are done. Left: one Rovo agent chat proven by hand.
2. WP-D3 (Week B, an isolated agent, after the Dec 6 freeze), WP-F7 (hero polish), WP-F9 (optional), WP-J1.
3. App page, what still looks weak (see "App page polish" below). `static/app/shots/` is the old WP-F6 set and is superseded.

## App page polish (2026-11-28)
The ten review items are done. Verified on the production build with `static/app/scripts/screens.mjs` (exit 0; 34 of 34 images pass 4.5:1, no cut-off text, no sideways scroll, no page errors) and every image was looked at in light and dark.

**Layout decisions (design 1.2 still describes the old order; the lead decides whether to update it):**
- **The funnel leads.** The count strip is the first card in the main column and notices (AI limit, outage banner) sit under it. Design 1.2 lists the banner first. Reason: the funnel stays where the placeholder drew it whatever else shows.
- **Setup is closed rows under the Proof card,** each with a one-line status ("On", "SHOP · Bug", "Loaded"). Design 1.2 says no tabs, so the chores fold instead of moving to a tab. The rail is 380px (was 360px).
- **On a site with no builds,** the main column teaches: the empty state, "What you will see here" in three steps, then the CI step as a full-width card. Setup leaves the CI row out until builds arrive, then takes it back.

**Per item:**
1. CI snippet: full width on an empty site (no wrap); in the rail it wraps after a dot, never mid-word, and Copy still copies the original text.
2. One lock covers the empty state's and Setup's sample buttons while a week loads or is removed.
3. The empty page's main column is the teaching content above.
4. The paste box says "Up to 64 KB" when empty and "Less than 1 KB of 64 KB" under one kilobyte.
5. A new-cause result has one "New cause" heading; the AI line reads "Suggested title".
6. The placeholder is drawn in the page's own classes (funnel, list heading, four cause cards, Proof, Setup rows). The log box is live while the rest loads.
7. See the layout decisions.
8. The title row is the kit's `AppShell` with the page's own smaller padding (`SHELL_PADDING` in `theme.ts`).
9. Re-checked on kit `v0.1.0`: "AI used today: 8% of today's limit. Resets at 12:00 AM."
10. The hold-out line carries a clock note: "It is scored once, after the rules are frozen." After the freeze: "Load the hold-out week under Setup to score it on this site."

**No jump between loading and loaded.** The loaded page stores its shape in `localStorage` (`why-red.layout`: window width, the funnel's top row, the notice height, a pinned Connect card's height) and the next placeholder draws it (`static/app/src/layoutMemory.ts`). Measured at 1280px on a return visit: the header, funnel, list top, cards 1 to 4, log box and Proof do not move; the Setup card changes height only where its row count differs.

**Still weak (as of 2026-11-28; the second pass below fixed the first-visit notice, the phone placeholder and the code chip):**
- A first visit cannot know about a banner or a Connect card, so the list moves down once by that height. A first visit to an empty site shows the funnel placeholder, then the empty state.
- On a phone the placeholder cards are shorter than the real ones (their text wraps), so the page grows under the first card.
- In the 380px rail the CI snippet still wraps four long lines.
- The kit's `SampleLimitReached` is a bordered card with large padding, next to the page's tinted outage banner; the two notices do not match.
- A short code chip can break at its hyphen on a phone ("shop-" / "api").

**Kit needs (not edited here):** a compact header option on `AppShell`; a stacked-card layout for `LoadingState` (the page draws its own placeholder until then); a compact tinted variant of `SampleLimitReached`.

## App page polish, second pass (2026-11-29)
Verified on the production build with `static/app/scripts/screens.mjs` (exit 0; 40 of 40 images pass 4.5:1; the 8 loading captures each report "nothing moved when the data landed"). Looked at by eye, in light and dark: ready and loading (first and return visit) at 1280px and 390px, and proof-open at 1280px.

**What changed:**
1. **Proof in plain words.** Each week reads "Found 6 of 6 real causes, 0 wrong groupings." (`plainScore` in `ProofStrip.tsx`). A wrong grouping is a group that mixes failures from more than one real cause (`wrongGroupings`: the per-cause rows under 100% clean, or at least 1 when precision is under 1). Precision and recall are on the help button, each with one plain line, and in "How we measured" above the per-cause table. Design 1.2 and 8 and the video script quote the new lines.
2. **No shift on a first visit.** With nothing remembered, the placeholder draws the sample week's shape: its note in the funnel's top row, its outage notice (set in the notice's own words, so it is as tall at any width) and six cards. Measured at 1280px and 390px: the funnel, list heading, six cards, log box, Proof and Setup do not move when the data lands.
3. **Phone placeholder as tall as the page.** Bars are set in stand-in words as long as the real lines, so they wrap where the text wraps, and a wrapped bar is one stripe per row (`.sc-skel-lines`). The layout memory (`why-red.layout`) now keeps each card's five part heights (up to 8 cards), valid for one window width; at another width the page draws what the last page held (note, notice, pinned card), in words.
4. **Also fixed:** a one-word code chip stays whole on a phone ("shop-api" no longer splits at its hyphen); the eval's cause ids are set as code; in dark mode the log box no longer stays light for 0.2 s after the theme lands (Atlaskit's textarea fade, measured frame by frame).

**The screens script now guards this:** for each loading capture it holds the mock answer back, records where each block sits, and fails the run if any block moves more than 1px when the data lands.

**A test was replaced, not weakened:** "draws the plain page when nothing usable is remembered for this window width" described the old first-visit behavior, which was the shift. Its clamp assertion moved into "reads a remembered shape safely", and the first visit is pinned by "draws the sample week on a first visit".

**Still weak:**
- A first visit to a site that is not the sample week still moves once: an unconnected site (the Connect card pushes the log box down), a site at the AI limit (the limit notice pushes the list down 86px at 1280px, 126px at 390px), and a site with no outage (the reserved notice slot closes). A fresh install paints the funnel-and-cards placeholder, then the empty page. Each is exact from the second visit on.
- In dark mode the page paints light for about 40 ms before the theme lands (measured in the preview; not measured inside Jira). The kit's `AppShell` turns the theme on after the first paint.
- The Setup placeholder always has five rows, so the Setup card can change height at the foot of the rail.
- A return visit's placeholder leaves the sample-week note's place empty (the height is held, no bar is drawn).
- In the 380px rail the CI snippet still wraps four long lines.
- The kit's `SampleLimitReached` is a bordered card with large padding, next to the page's tinted outage banner; the two notices do not match.
- "Searchable in Rovo · version 4" on each card is a version number most readers will not need (the wording is set in `docs/design.md`, so the lead decides).
- The hold-out line reads "Not scored yet." until Week B is scored on Dec 8, so today the Proof card proves only the tuning week.

**Kit needs (for Main):** `AppShell` could turn the theme on before the first paint; the earlier three still stand.

## Kit v0.1.0 (2026-11-28)
Synced with `scripts/sync-kit.mjs` to tag `v0.1.0` (commit 3d4614f); `src/kit/` was not edited. Gate above is after the move.

**Breaking changes adapted:**
- `ensureIssue` and `ensureProject` return `{ id, key }`. The issue-key read-back (`jiraIssueKeyOf`, `issueKeyOf`, `ISSUE_KEY`, the seed job's `realKey()`) is deleted; the app stores `created.key`.
- `canRerun` defaults to one run a day, which is what design 3.3 asks for "Re-score on this site"; no override.
- `kit.getJob` shows state only to the job's owner. `startSeed`, `removeSample` and `rescore` pass `req.context.accountId` as `owner`; `canViewJob` lets a site admin view the admin-only job types (`ADMIN_JOB_TYPES`: seed, unseed, eval on site).
- `JobProgress.onDone` now receives the final job, not a status string (`SampleData.tsx`).
- The `LimitsLine` and `SampleLimitReached` copy changed ("8% of today's limit. Resets at <local time>.", "The limit resets every day."); the UI test anchors follow it exactly.

**rc1 workarounds deleted:**
- `KitUserError` now comes from the barrel (finding p).
- `src/eval/shims/` and its resolve hook are gone; `npm run eval -- --ai claude` runs the kit in plain Node through `useNodeRuntime()` (findings n, o). A vitest case proves a cap write succeeds in strict mode.
- The `EvalView` is no longer copied to KVS: `runEval` stores `rules_hash` as `promptHash` and the frozen flag and per-cause scores as string `meta`, and the page rebuilds the view from `lastEval` (finding l).
- `init({ appName: 'Why Red' })` sets the name the kit shows users. There was no daily-token env mutation to delete.

**Kept, with the reason:**
- The app SQL counter in `src/ai/caps.ts`: the kit caps count tokens a day and dollars a month, not 30 pair calls an hour or 20 pastes per user a day.
- `node:sqlite` in the store tests: the kit declined a parsing SQL fake.
- `static/app/src/kitBridge.ts`: it ships in the bundle (real bridge inside Forge, the app mock elsewhere), and app bundles must never import `src/kit/testing`.
- `kitUiResolve`: `kitUiVitePreset()` only dedupes, and `src/kit/ui` sits outside `static/app`, so its bare imports and its `@forge/bridge` still need the plugin. The preset is now spread into `vite.config.ts`.
- The app test fakes (`test/jira/fakeStore.ts`): they stub at the `kitAdapter` seam; the kit fakes stub the Forge packages.

## Kit v0.1.1 (2026-11-28)
Synced to tag `v0.1.1` (d6faeef); `src/kit/` was not edited. The sync alone changed no behavior.

**Adopted, workarounds deleted:**
- `getInstallId` (through `kit().getInstallId()`): replaces `installId()` in `src/wiring.ts`, which stringified the whole installation ARI. Seed idempotency keys now use the bare install id; nothing was deployed, so no stored key changes.
- `LimitsLine atLimit="line"`: replaces the Setup panel's own "Today's AI limit is used up" text. At the limit the page shows one kit notice in the main column and Setup keeps the plain usage line.
- `AppShell compact` and `ErrorState align="left"`: replace the `SHELL_CSS` `!important` overrides in `theme.ts` (kept only a max-width rule) and the unused `headingMedium` font. The title is now the kit's 16px, not 20px.
- `kitUiVitePreset({ cjsInterop: true })`: the production build renders every icon and button with plain Atlaskit default imports, so the app's `unwrapDefault` and its 12 call sites are gone (proven by the 34-scene production-build screenshot run).

**Kept, with the reason:**
- `kitUiResolve`: the kit's own note says it needs a separate design.
- Own test fakes: the app stubs at `kitAdapter`; the bridge fake additions replace nothing here (the UI tests use the app mock backend).
- `runInJob`, `stateFor`: no matching app code (no test calls the internal job context; job state holds counts and the app's own results, and every job is owner or admin only).

**Screenshots:** retaken with `static/app/scripts/screens.mjs` (production build), 34 of 34 pass 4.5:1; light and dark of ready, cap and setup-open reviewed by eye.

## Kit rc1 findings (for Main; the kit was never edited)
- **(a)** rc1 is the full kit, not a slice.
- **(b)** The kit's test fakes are not vendored, so app tests install their own through `setKitRuntime`.
- **(c)** The kit UI needs the resolver plugin, its path aliases and its dependencies in the app.
- **(d)** Mock mode needs a `kitBridge` stand-in, because the kit UI calls `@forge/bridge` directly.
- **(e)** `AppShell` does not inject page CSS.
- **(f)** The `SampleLimitReached` copy differs from the design.
- **(g)** The backend needs `@anthropic-ai/sdk`, `@forge/events`, `@forge/llm` and `@forge/sql`.
- **(h)** The barrel exports extra types beyond contract.md.
- **(i)** The kit caps are not in the barrel, so the app keeps its own SQL counter.
- **(j)** The job payload lives in `kit_job`, not the queue event, so the wording of design 9 and CLAUDE.md rule 7 must change.
- **(k)** The kit SQL fakes do not parse SQL, so the store tests use `node:sqlite`.
- **(l)** `runEval` cannot take `labelsHash` or `promptHash`, and its metrics hold numbers only, so the `EvalView` is kept in KVS.
- **(m)** `ensureIssue` and `ensureProject` return the numeric id, not the key.
- **(n)** `getLlm()` cannot run outside Forge: `@forge/llm` throws at import, and the cache, caps and trace need KVS and SQL. The eval CLI maps the four Forge packages to stand-ins in `src/eval/shims/` through a resolve hook (`register.mjs`).
- **(o)** The kit caps write through `kvs.transact().set().execute()`. A stand-in without `transact` makes every cap record fail quietly ("cap record failed"), while the call itself still succeeds.
- **(p)** `KitUserError` is not in the barrel; the app re-exports it from `src/kit/internal/errors` through `kitAdapter`.

## Plan and contract problems found
- **Contract changes made by the lead:**
  - the create action gained `throughEventAt`;
  - `replay` takes options and returns `verdicts`;
  - `SetupView` gained `hasSecret` (requested by Main for the secret fix).
- **Week A is 135 red builds, not about 214.** The scenarios and one id per run do not fit more into 4400–4650. The mock page now reads the real numbers. The eval counts failures per cause, not builds, so the mock splits the 135 run tiles across cards in proportion to failures.
- **Seed idempotency:** the seed key gains a generation suffix after an unseed; the unseed key is `unseed:<generation>`, so a double click enqueues once.
- **On-site eval is rules-only.**
- **Fixed 2026-11-28:** the inline-ingest retry gap, the duplicated 30-minute comment rule and the `workItemKey` "UTF-8" match (see the table above). The comment on the `workItemKey` field in `src/contracts.ts` still shows the bare regex; the contract is frozen, so the lead updates it.
- **Kept on rename, on purpose:** `SAME_CAUSE_PROMPT`, the job `sc.sameCause` and the `sameCause` method name the task (are these the same cause?), not the product; the frozen seed data keeps `ci.same-cause.example` run URLs and the `same-cause/weekA/` SHA seed; the `sc_` tables and `sc.` jobs stay. No prompt text contains the old name.
- **`forge lint` is in `gate`,** but it needs a login and analytics consent (kit C16).
- **`resolverContracts.ts`** keeps an unused `Cause` import, exactly as section 4.1 specifies.
- **The handler map names differ from the kit's re-export names.**
- **The thin `sync-kit` wrapper conflicts** with the kit's "no wrapper" guidance.
- **The UI tests run in happy-dom, not jsdom.** jsdom 27 and later do not support Node 23 (this Mac's default). jsdom 31's undici binds `zlib.createZstdDecompress`, which Node 23.6.1 lacks.
