# Status (2026-11-28, end of the offline build session)

## Gate
`npm run gate:local` exits 0:
- **typecheck:** 0 errors (`tsconfig.json` and `tsconfig.ui.json`).
- **lint:** `eslint . --max-warnings 0` passes with 0 warnings.
- **test:** vitest 579 passed and 1 skipped, out of 580 tests in 31 files. The skip is the post-freeze branch of `test/frozen.test.ts`, because `seed/FROZEN.json` does not exist yet.
- **build:** `static/app` builds. Vite warns about chunk size, which is not an error.
- **kit check:** skipped (pre-sync).
- **forge lint:** pending unlock.

**Week A eval, rules only** (`npm run eval -- --week A --ai rules`, rules_hash `72d4eacf2f53373b`):

| Measure | Result |
|---|---|
| Precision | 1.000 |
| Recall | 1.000 |
| Causes found | 6 of 6 |
| Issues filed | 5 of 5 expected |
| Banners | 1 of 1 expected |
| Wrong "Not yours" | 0 |
| "Not yours" found | 0.868 |
| Exact-signature baseline | recall 0.539, 4 of 6 causes |
| One-issue-per-test baseline | 39 issues |

This meets the WP-E6 bar. The results are in `eval/results/weekA.rules.json`.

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

## Waiting on the kit (Dec 1 sync, tag `v0.1.0`)
- **WP-F1:** Forge base, `sqlStore` (must pass `test/store/storeContract.ts`), ingest web trigger, `sc.processRun` job, retention.
  - Wire `index.flushComments` through `makeFlushComments(getStore)` (`src/jobs/flushComments.ts`).
  - Wire `appResolver` deps (`setAppDeps`).
- **WP-F8:** seeder and on-site eval.
- `scripts/sync-kit.mjs` and `kit:check` back in `gate:local`.
- The `--ai claude` eval. The CLI refuses it until the kit's `getLlm` exists.
- **The real `@kit/ui`.** The page uses `static/app/src/kitShim/ui.tsx` through the alias in vite, vitest and `tsconfig.ui.json`. After the swap, the kit's `JobProgress` and `LimitsLine` call `@forge/bridge` directly, so they do not work in mock mode.

## Waiting on a site or account (owner unlock, build-plan section 11)
- Running spikes SC1 (graph, the kill gate), SC2 (lozenge) and SC3 (ingest), and writing `spikes/RESULTS.md`.
- WP-F3 (graph connector and sync) and WP-F5 (sidebar and Rovo), which depend on the SC1 and SC2 results.
- `forge lint`, which needs a login and the analytics consent prompt, then deploy, install and the Forge variable for the Claude key.
- A live Jira check of WP-F2 (labels, ADF rendering, comment posting).
- A live prompt check of WP-F4 against Claude (at most $0.50).

## Next work package
**WP-F1** on Dec 1 after the kit sync. It needs `sqlStore`, ingest and the `processRun` job, and its brief must carry these findings from this session:
1. **Recompute verdicts after a Bug is filed.** A verdict computed in the same `processRun` that files the issue lacks "Follow SHOP-n" (E5 finding). F1 must recompute verdicts after `setJiraKey`.
2. **`logComment` must also set `cause.lastCommentEventAt`**, or the first comment repeats the failures the Bug lists. The create action now carries `throughEventAt`, and the Jira writer logs it.
3. **The real store needs a reclaim for causes stuck in `creating`.** A hard kill between the claim and `setJiraKey` leaves one there. The kit has no adopt-by-label lookup, so an orphan issue is possible.
4. **Make `kvsCounter` (AI caps) atomic** in the store, or accept small overshoot. It reads and then writes.

Then WP-D3 (Week B, an isolated agent, after `npm run freeze` on Dec 6), WP-F7 (hero polish), WP-F9 (optional) and WP-J1.

## Plan and contract problems found
- **Contract changes made by the lead:**
  - the create action gained `throughEventAt`;
  - `replay` takes options and returns `verdicts`.
- **Week A is 135 red builds, not about 214.** The scenarios and one id per run do not fit more into 4400–4650. The mock page still shows 214 and placeholder proof numbers, and must take the real eval numbers before the video.
- **The kit's `ensureIssue` flattens the description.** ADF goes through `extra`, and the kit returns a numeric id, not a key.
- **The flush job's 30-minute rule repeats logic from `issueRules`.** Keep them in step.
- **The `workItemKey` regex matches "UTF-8".**
- **`forge lint` is in `gate`,** but it needs a login and analytics consent (kit C16).
- **`resolverContracts.ts`** keeps an unused `Cause` import, exactly as section 4.1 specifies.
- **The handler map names differ from the kit's re-export names.**
- **The thin `sync-kit` wrapper conflicts** with the kit's "no wrapper" guidance.
- **The UI tests run in happy-dom, not jsdom.** jsdom 27 and later do not support Node 23 (this Mac's default). jsdom 31's undici binds `zlib.createZstdDecompress`, which Node 23.6.1 lacks.
