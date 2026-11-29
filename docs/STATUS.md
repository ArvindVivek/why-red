# Status (2026-11-28, after the kit v0.1.0 move)

## Gate
`npm run gate:local` (with `/opt/homebrew/bin/node`) exits 0:
- **typecheck:** 0 errors (`tsconfig.json` and `tsconfig.ui.json`).
- **lint:** `eslint . --max-warnings 0` passes with 0 warnings.
- **test:** vitest 691 passed and 1 skipped (692 tests) in 43 of 43 files; 43 test files are on disk. The skip is the post-freeze branch of `test/frozen.test.ts`, because `seed/FROZEN.json` does not exist yet.
- **build:** `static/app` builds. Vite warns about chunk size, which is not an error.
- **kit check:** clean (`scripts/sync-kit.mjs --check`, kit `v0.1.0`, commit 3d4614f).
- **forge lint:** pending unlock.

**Week A eval** (rules_hash `72d4eacf2f53373b`, 135 red builds):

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

## Security review (2026-11-28)
- **Every mutation in the app resolver is admin-only:** `revealSecret`, `rotateSecret`, `saveSettings`, `sendTestPost`, `startSeed`, `removeSample`, `sendOneMore` and `rescore`. A non-admin gets the themed "Only a Jira admin can do this." The page disables those buttons with a tooltip.
- **Issue data is filtered by the caller:** `getOverview` links only the Jira issues the caller can open (`asUser` issue check). Every viewer still sees the cause cards, which are site CI data.
- **`getSetup`:** a non-admin gets no secret value and no web trigger address, only `hasSecret`. The wiring no longer reads the value for a non-admin, and `setupFrom` drops both as a second guard.
- **`checkLog`** is read-only, open to any user, returns no Jira keys, and its AI use is capped at 20 per user per day.
- The kit's own resolvers (`kit.limits`, job progress) are kit-owned and were not changed.

## Blocked
- **Owner unlock (build-plan section 11):** running spikes SC1 (graph, the kill gate), SC2 (lozenge) and SC3 (ingest); `forge lint`, deploy, install and the Forge variable for the Claude key; a live Jira check of WP-F2; a deployed check of the seeder and on-site eval. No Atlassian account exists yet, so nothing has deployed.
- **WP-F3** (graph connector and sync) and **WP-F5** (sidebar and Rovo) wait on SC1 and SC2. The seeder's graph steps wait on WP-F3.
- **Week B** is not bundled; it is captured Dec 6 to 7 by WP-D3 after `npm run freeze`.

## Next
1. Once the owner unlocks: run SC1, SC2 and SC3, then WP-F3 and WP-F5.
2. WP-D3 (Week B, an isolated agent, after the Dec 6 freeze), WP-F7 (hero polish), WP-F9 (optional), WP-J1.
3. App page polish (not bugs, seen in `docs/screens/`): the YAML snippet is cut at the rail edge (it scrolls sideways, with no visible scroll bar on macOS); while a sample week loads, the rail's Load buttons stay enabled; the empty page leaves the left column blank under a small empty state; the paste box rounds 70 bytes up to "1 KB"; a new-cause result says "New cause" twice; the skeleton's list rows do not match the cause cards. `static/app/shots/` is the old WP-F6 set and is superseded.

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
