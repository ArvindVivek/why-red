# Same Cause: Devpost submission (pre-filled)

**How to use this file:**
- Fill in only the `<...>` placeholders before submitting.
- Replace every bracketed number `[n]` with the real value from the proof strip, `eval/results/*.json` and the gate on submission day. Never round up.
- Remove any sentence about a feature that was cut (build-plan section 9).

**Rivals (research.md section c):** Déjà-vu CI, ShipProof and FlakeLens also group CI failures. This text never claims we are the only tool that groups failures, or the first to do so.

## Project name
Same Cause

## Tagline (at most 200 characters)
Your build is red. Same Cause tells you in Jira whether it is your change, with proof, and files one issue for the real cause instead of forty.

## Category
Software Teams

## Bonus prize claims
| Bonus | Claim | Evidence the judges need |
|---|---|---|
| **Best Teamwork Graph Integration (primary)** | Same Cause is a Teamwork Graph **connector**. It writes one `atlassian:document` per CI failure cause, linked by `associations` to the Jira work items it affects and to its Bug. Atlassian's own Rovo Search and Rovo Chat find causes with no Same Cause agent in the loop. The full connection lifecycle is handled: `onConnectionChange` (CREATED, UPDATED and DELETED), backfill on Connect, an outbox with `updateSequenceNumber` versions, batches of up to 100, and a "Connect to turn on search" state until an admin connects. Each Document is versioned: when main is fixed, its status changes to "Fixed on main at commit …", and each cause card shows its search version. "Remove sample data" removes the sample Documents. [Keep ONE of these two sentences, per build-plan WP-F9: "It also reads the graph: for Bitbucket runs, the work item's linked pull request gives the PR-open time that the 'main before your PR' proof needs." OR "Same Cause writes to the Teamwork Graph; it does not read from it."] | `manifest.yml`: `graph:connector` `same-cause-causes` with `objectTypes: [atlassian:document]` and `datasource.onConnectionChange`. Source: `src/graph/connector.ts`, `documents.ts`, `sync.ts` [and `prOpened.ts` if the read shipped]. Video at 0:47 (short) and 3:45 (full). Judge guide step 5 (with the Connect screenshot). Screenshot `docs/shots/rovo-search-tsc.png`: Rovo Search "tsc" finds the cause Document, which opens SHOP-201 |
| Best Rovo Agent (secondary; drop this row if the agent was cut) | The Same Cause agent with one action, `why-is-my-build-red`. It returns the stored, rule-based verdict and evidence, so the text is identical to the work item sidebar | `manifest.yml` `rovo:agent` `same-cause-agent` and action `why-is-my-build-red`; `src/rovo/whyRed.ts`; judge guide step 4 |

## Links
| Field | Value |
|---|---|
| Install link | `<INSTALL_LINK>` |
| Demo video | `<YOUTUBE_URL>` |
| Source code | `<GITHUB_URL>` (MIT) |
| Judge guide | `<GITHUB_URL>/blob/main/docs/judge-guide.md` |

## Inspiration
At Atlassian, flaky tests caused up to 21% of Jira Frontend master build failures, and reruns waste over 150,000 developer hours a year ([Atlassian Engineering](https://www.atlassian.com/blog/atlassian-engineering/taming-test-flakiness-how-we-built-a-scalable-tool-to-detect-and-manage-flaky-tests)). Most of that time goes on one question: "Did I break this?" Tools that file one issue per failing test also over-count. Parry et al. found that 75% of flaky tests fail in clusters that share a cause, within the projects they studied ([arXiv 2504.16777](https://arxiv.org/abs/2504.16777)).

## What it does
- **It answers "Is it my change?" on the developer's own Jira work item.** The sidebar says **Not your change** only with proof: the same failure also happened on a run that cannot contain the change. That means main before the PR was opened, main before the run on a commit without the branch's changes, another branch sharing none of its commits, or (for build-machine and network causes) other repos. The evidence line names the run, for example "Also failed on main at 09:58 (run 4412), before your PR was opened."
- **Without proof, it says Possibly yours** and names the first failing commit. AI never makes this call.
- **It files one Jira issue per real cause, by kind:**
  - A regression on main gets one Bug naming the commit that started it.
  - A build-machine change gets one Bug at its 3rd failure.
  - A random failure gets one Bug once it is seen on 2 separate days.
  - An outside outage gets a banner, and a Bug only if it happens on 3 separate days.
  - Later failures add one batched comment, never a new issue.
- **It writes every cause into the Teamwork Graph,** linked to its work items, so anyone can find it in Rovo Search and Chat.
- **The sample week:** [214] red builds became [6] causes and [5] Jira issues plus [1] banner. A tool that files one issue per test would have filed [41].
- **Proof you can check:**
  - A hold-out week the rules were never tuned on: precision [P], recall [R].
  - Wrong "Not your change": [0].
  - A paste box for your own logs.
  - A rules-only mode with AI off.

## How we built it
- **Forge on Jira.** Modules:
  - A `webtrigger` takes one `curl` from GitHub Actions or Bitbucket Pipelines.
  - Forge queues (through a small shared job library) process each run in idempotent steps.
  - **Forge SQL** holds runs, failures, signatures, causes and verdicts; **KVS** holds settings, the per-install ingest secret and connection state.
  - Scheduled triggers flush batched comments, enforce 30-day retention and re-queue stuck jobs.
  - The sidebar is a `jira:issueContext` (UI Kit) with a dynamic status lozenge; the app page is a `jira:globalPage` (Custom UI, React and Atlaskit).
  - A `graph:connector`, plus a `rovo:agent` and action.
- **The engine is pure TypeScript with no Forge imports.** The same code runs in Forge and in the offline eval:
  - **Signatures.** Redact secrets, normalize the log, pick the error line with [about 20] ordered patterns, add the top 3 frames, then hash. The test name is left out, so 14 tests failing on one shared fixture share one signature.
  - **Grouping.** First exact signatures, then signatures that fail together in the same runs (Parry's method), and only borderline pairs go to AI.
  - **Kinds.** Each cause gets a kind by an ordered rule table, and each rule records its evidence.
  - **Order-independence.** Every rule is a pure function of stored rows using event time, so replaying the week in any order gives identical results. A test pins this.
  - **The verdict** is a deterministic function with [n] example tests and 5 property tests (fast-check, 1,000 runs each). The key property is "no proof, no clearing".
- **AI is small and optional.** Claude Haiku 5.5 does two jobs: it decides whether two borderline groups are the same cause, and it writes a plain cause title.
  - It uses structured outputs, and code checks every answer again.
  - Log text is treated as data.
  - Per-install and global caps apply.
  - The page shows every call and its cost ([21] calls, $[0.003] for the sample week).
  - With AI off, the rules do everything.
- **Real data.** The sample week is real failure logs from eight sample repos, replayed as one week. Three small demo repos, built to fail, ran locally in Docker to produce the logs, and a schedule spreads them over eight repo names and five days:
  - A real `tsc: command not found` on an Ubuntu 26.04 image.
  - A real SQLite fixture race across 14 tests.
  - A real timing test.
  - A real regression commit and its fix.
  - Real registry timeouts.
  - **One cause is simulated and labeled:** a local stub returns Docker Hub's 429.
- **Eval.**
  - Week A was used for tuning. Then the rules were frozen with a hash (`rules_hash` [hash]).
  - Week B, a second set of real failure logs with causes the rules had never seen, was captured afterwards by a separate agent that never saw the rules, with its truth file written before scoring.
  - We chose the hold-out causes; the rules were frozen before any of its logs existed.
  - Both scores are on the page, and the judge can re-score on their own site.
- **[n] unit and property tests.** The gate is typecheck, lint, `forge lint` and build.

## How it meets the technology requirement
- It is a Forge app on Jira.
- It uses the Forge modules listed above, Forge SQL and KVS, the Jira REST API (issues, comments, search) and the Teamwork Graph connector API (`@forge/teamwork-graph` `setObjects`), plus Rovo.

## Challenges we ran into
- **Making "Not your change" safe.** A wrong "not yours" is worse than no answer, so the verdict needs a run that provably cannot contain the change, matched on the exact signature. A group joined only by AI never counts as proof. We wrote the rule as a table and tested it with properties, not examples alone.
- **Order and time.** CI posts arrive late, twice, or out of order. Every rule uses the build's own start time and is recomputed from stored rows, so the outcome never depends on arrival order.
- **Not filing noise.** Outside outages are real but not your team's bug. They get a banner first, and an issue only if they keep coming back (on 3 separate days), following Red Hat's published practice.
- **The Teamwork Graph is in preview.** We read Atlassian's reference connector, handled the Connect lifecycle, and show a clear "Connect to turn on search" state until an admin connects. [Add the SC1 finding, for example the principal type that worked.]
- **Honest demo data.** Building repos that fail for real took longer than writing fake logs, and it is why the hold-out score means something.

## Accomplishments that we're proud of
- Hold-out week: precision [P], recall [R], [n] of 5 causes found, and **zero wrong "Not your change" verdicts**.
- [5] Jira issues instead of [41] for the same week, without hiding the real regression.
- Rovo Search finds our causes with no agent of ours involved.
- One `curl` step works for both GitHub Actions and Bitbucket Pipelines.

## What we learned
- Proof is easier to check than confidence. "It also failed on main before your PR" can be verified in one click; a score cannot.
- Grouping by "fails together" catches shared-fixture causes that error text alone splits apart.
- The Teamwork Graph makes an app's knowledge part of Atlassian's own search. That is a better home for it than another dashboard.

## What's next for Same Cause
- A DevOps Builds tab integration.
- Repo-level settings for the issue thresholds.
- More CI sources (GitLab, Jenkins) through the same one-`curl` ingest.
- Linking each cause Document to the pull requests it affected, not only to work items.
- [Only if the graph read did not ship:] Reading the work item's linked pull request from the Teamwork Graph, so Bitbucket runs get the "main before your PR" proof too.

## Built with
forge, jira, teamwork-graph, rovo, forge-sql, forge-kvs, typescript, react, atlaskit, ui-kit, vite, vitest, fast-check, docker, claude, anthropic-api, github-actions, bitbucket-pipelines

## What data is sent outside Atlassian
- **When:** only when AI is on (the default), and only for borderline groups and cause titles.
- **What:** the **redacted**, cleaned error line, the top 3 stack frames and at most two log excerpts of 2 KB or less each are sent to Anthropic (`api.anthropic.com`).
- **Redaction:** secrets are removed before anything is stored or sent (AWS keys, GitHub and Slack tokens, bearer tokens, passwords in URLs and settings, private keys, JWTs).
- **Never sent:** Jira content, user names or emails. The CI payload has no author fields at all.
- **Rules only:** with AI set to "Rules only", nothing leaves Atlassian except what Jira itself does.
- **Retention:** only a redacted 4 KB excerpt per failure is stored, and it is kept 30 days.
- **Search visibility:** when connected, the cause summaries in the Teamwork Graph are visible to everyone on the site. The Connect card says so.

## Testing instructions for judges
1. **Install** from `<INSTALL_LINK>` on a Jira site with Rovo. Connecting search later needs an org admin.
2. **Load the sample week.** Open **Apps → Same Cause** and click **Load sample week**. It takes about [N] minutes, with a progress bar.
3. **See a cleared build.** Open **SHOP-142**. The sidebar's **Build check** says "Not your change"; expand it to see the evidence run.
4. **See an uncleared build.** Open **SHOP-150**, which says "Possibly yours" with the first failing commit.
5. **Turn on search, once.** Go to Atlassian Administration → Apps → Site → Connected apps → Same Cause → Connections → **Connect** (any nickname). After indexing (up to 30 minutes), type **tsc** in Rovo Search.
6. **Send one more failure.** Back on the app page, click **Send one more failure**. SHOP-201 gets one comment, not a new issue.
7. **Try your own log.** Paste any failed CI log into **Paste a failed log**.
8. **See it work without AI.** Flip **AI titles and merging** to **Rules only**: everything still works.
9. **Clean up.** Click **Remove sample data** when you are done.

The full guide is at `<GITHUB_URL>/blob/main/docs/judge-guide.md`.

## Image gallery (upload in this order)
1. `docs/shots/sidebar-not-yours.png`: SHOP-142 "Not your change" with the evidence line.
2. `docs/shots/sidebar-possibly-yours.png`: SHOP-150.
3. `docs/shots/app-page.png`: the count strip and cause list.
4. `docs/shots/rovo-search-tsc.png`: the cause Document in Rovo Search.
5. `docs/shots/proof-strip.png`: the Week A and Week B scores.
6. `docs/shots/connect-card.png`: the "Connect to turn on search" state.

## Eligibility (owner fills in)
`<owner: entrant details and eligibility statements in your own name>`
