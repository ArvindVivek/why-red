# Why Red: Devpost submission (ready to paste)

**How to use this file:** every section below is one Devpost field, in form order. Paste the text under each heading. Only these placeholders remain:
- `<INSTALL_LINK>`: the judge install link. It is kept out of this public repo; the owner pastes it from the private planning repo (`codegeist-2026/docs/install-links/why-red.txt`).
- `<YOUTUBE_URL>`: the film, after the footage (Dec 15 to 17).
- `[P]`, `[R]`, `[n]`: the hold-out week score, read from the Proof card after Week B is scored once (Dec 8). Never round up.
- Eligibility and Submit are the owner's.

**Rivals (research.md section c):** Déjà-vu CI, ShipProof and FlakeLens also group CI failures. This text never claims Why Red is the only tool that groups failures, or the first.

**Numbers below** were read from a fresh install on cg26-clean on 2026-12-05 (production 2.5.0) and match `eval/results/weekA.*.json`. Gate: 844 tests passed + 1 skipped in 58 files; typecheck, lint, build, kit check and `forge lint` clean.

## Project name
Why Red

## Elevator pitch (at most 200 characters)
Your build is red. Why Red says "Not your change" in Jira only with proof, files one issue per real cause instead of dozens, and puts every cause in the Teamwork Graph.

## Category
Software Teams

## Bonus prizes
- Best Teamwork Graph Integration (primary)
- Best Rovo Agent (secondary)

## Bonus write-up
**Best Teamwork Graph Integration.** Why Red is a Teamwork Graph connector (`graph:connector` `why-red-causes` in `manifest.yml`). It writes one `atlassian:document` per CI failure cause, linked by `associations` to the Jira work items it affects and to its Bug, so Atlassian's own Rovo Search finds a cause without opening Why Red. It handles the full connection lifecycle: `onConnectionChange` (created, updated, deleted), a backfill on Connect, an outbox with versioned `updateSequenceNumber` values, batches of up to 100, an hourly sweep that retries, and a "Connect to turn on search" card until an admin connects. Documents respect Jira privacy: a cause names issue keys and the error line only for projects everyone on the site can browse (including issue security levels); otherwise it says "Filed (open Why Red to see the issue)". "Remove sample data" removes the sample Documents. Why Red writes to the Teamwork Graph; it does not read from it. Source: `src/graph/connector.ts`, `documents.ts`, `sync.ts`, `openProjects.ts`. Verified live: Rovo Search for "tsc command not found" finds the cause with its key, SHOP-12.

**Best Rovo Agent.** The "Why Red" agent (`rovo:agent` `why-red-agent`) has one action, `why-is-my-build-red`. Given a work item key or a CI run link, it returns the stored, rule-based verdict and its evidence, so its answer matches the work item panel word for word: the AI in Rovo explains, but never decides whether a build is yours. Source: `src/rovo/whyRed.ts`. Open it from Rovo → Agents → All agents → Why Red.

## About the project

### Inspiration
At Atlassian, flaky tests caused up to 21% of Jira Frontend master build failures, and reruns waste over 150,000 developer hours a year ([Atlassian Engineering](https://www.atlassian.com/blog/atlassian-engineering/taming-test-flakiness-how-we-built-a-scalable-tool-to-detect-and-manage-flaky-tests)). Most of that time goes on one question: "Did I break this?" Tools that file one issue per failing test also over-count. Parry et al. found that 75% of flaky tests fail in clusters that share a cause, within the projects they studied ([arXiv 2504.16777](https://arxiv.org/abs/2504.16777)).

### What it does
- **It answers "Is it my change?" on the developer's own Jira work item.** The Why Red panel says **Not your change** only with proof: the same failure also happened on a run that cannot contain the change. That means main before the pull request was opened, main before the run on a commit without the branch's changes, another branch sharing none of its commits, or (for build-machine and network causes) other repos. The evidence names the run, for example "Also failed on main at 09:58 (run 4412), before your PR was opened."
- **Without proof, it says Possibly yours** and names the first failing commit. AI never makes this call.
- **It files one Jira issue per real cause, by kind:**
  - A regression on main gets one Bug naming the commit that started it.
  - A build-machine change gets one Bug at its 3rd failure.
  - A failure that fails at random gets one Bug once it is seen on 2 separate days.
  - An outside outage gets a banner, and a Bug only if it happens on 3 separate days.
  - Later failures add one batched comment, never a new issue.
- **It writes every cause into the Teamwork Graph,** linked to its work items, so anyone can find it in Rovo Search, and the Why Red Rovo agent answers "Why is the build red on SHOP-1?" with the same proof.
- **The sample week:** 135 red builds became 6 causes, 5 Jira issues and 1 banner. A tool that files one issue per failing test would have filed 39.
- **Proof you can check:**
  - Sample week: 6 of 6 real causes found, 0 wrong groupings.
  - A hold-out week the rules were never tuned on: precision [P], recall [R].
  - Wrong "Not your change": 0.
  - A "Check a log" box for your own logs, which writes nothing to Jira.
  - A rules-only mode with AI off.

### How we built it
- **Forge on Jira.** Modules:
  - A `webtrigger` takes one `curl` step from GitHub Actions or Bitbucket Pipelines.
  - Forge queues (through a small shared job library) process each run in idempotent steps.
  - **Forge SQL** holds runs, failures, signatures, causes and verdicts; **KVS** holds settings, the per-install ingest secret and connection state.
  - Scheduled triggers flush batched comments, enforce 30-day retention, re-queue stuck jobs and sweep the graph outbox.
  - The work item panel is a `jira:issueContext` (UI Kit) with a status lozenge; the app page is a `jira:globalPage` (Custom UI, React and Atlaskit).
  - A `graph:connector`, plus a `rovo:agent` and its action.
- **The engine is pure TypeScript with no Forge imports.** The same code runs in Forge and in the offline eval:
  - **Signatures.** Redact secrets, normalize the log, pick the error line with 16 ordered patterns, add the top 3 frames, then hash. The test name is left out, so 14 tests failing on one shared fixture share one signature.
  - **Grouping.** First exact signatures, then signatures that fail together in the same runs (Parry's method); only borderline pairs go to AI.
  - **Kinds.** Each cause gets a kind from an ordered rule table, and each rule records its evidence.
  - **Order-independence.** Every rule is a pure function of stored rows using the build's own time, so replaying the week in any order gives identical results. A test pins this.
  - **The verdict** is a deterministic function with 47 example tests and 6 property tests (fast-check, 1,000 runs each). The key property is "no proof, no clearing".
- **AI is small and optional.** Claude Haiku 5.5 does two jobs: it decides whether two borderline groups are the same cause, and it writes a plain cause title.
  - It uses structured outputs, and code checks every answer again.
  - Log text is treated as data.
  - Per-install and global caps apply.
  - The Proof card shows AI calls and their cost (the offline sample-week eval: 18 calls, under $0.001).
  - With AI off, the rules do everything.
- **Real data.** The sample week is real failure logs from eight sample repos, replayed as one week. Three small demo repos, built to fail, ran locally in Docker to produce the logs, and a schedule spreads them over eight repo names and five days:
  - A real `tsc: command not found` on an Ubuntu 26.04 image.
  - A real SQLite fixture race across 14 tests.
  - A real timing test.
  - A real regression commit and its fix.
  - Real registry timeouts.
  - **One cause is simulated and labeled:** a local stub returns Docker Hub's 429.
- **Eval.**
  - Week A was used for tuning. Then the rules were frozen with a hash (`rules_hash` `a64a45dc91d7d976`).
  - Week B, a second set of real failure logs with causes the rules had never seen, was captured afterwards by a separate agent that never saw the rules, with its truth file written before scoring.
  - We chose the hold-out causes; the rules were frozen before any of its logs existed.
  - Both scores are on the page, and a judge can re-score on their own site.
- **844 unit and property tests** (plus 1 skipped). The gate is tests, typecheck, lint, build and `forge lint`.

### Challenges we ran into
- **Making "Not your change" safe.** A wrong "not yours" is worse than no answer, so the verdict needs a run that provably cannot contain the change, matched on the exact signature. A group joined only by AI never counts as proof. We wrote the rule as a table and tested it with properties, not examples alone.
- **Order and time.** CI posts arrive late, twice, or out of order. Every rule uses the build's own start time and is recomputed from stored rows, so the outcome never depends on arrival order.
- **Not filing noise.** Outside outages are real but not your team's bug. They get a banner first, and an issue only if they keep coming back (on 3 separate days), following Red Hat's published practice.
- **The Teamwork Graph is in preview.** We read Atlassian's reference connector, handled the Connect lifecycle, and made a test Document reach Rovo Search before building on it (indexed in about 2 minutes). Keeping search private took care: a cause that names a work item must not leak it to people who cannot browse that project, so Documents carry keys and error lines only for open projects, and are re-sent when that changes.
- **A free-tier budget.** Forge SQL has a monthly request quota, so idle scheduled work now costs one request per tick, and a full sample load fits comfortably inside it.
- **Honest demo data.** Building repos that fail for real took longer than writing fake logs, and it is why the hold-out score means something.

### Accomplishments that we're proud of
- Hold-out week: precision [P], recall [R], [n] of 5 causes found, and **zero wrong "Not your change" verdicts**.
- 5 Jira issues instead of 39 for the same week, without hiding the real regression.
- Rovo Search finds our causes with no agent of ours involved.
- One `curl` step works for both GitHub Actions and Bitbucket Pipelines.

### What we learned
- Proof is easier to check than confidence. "It also failed on main before your PR" can be verified in one click; a score cannot.
- Grouping by "fails together" catches shared-fixture causes that error text alone splits apart.
- The Teamwork Graph makes an app's knowledge part of Atlassian's own search. That is a better home for it than another dashboard.

### What's next for Why Red
- Reading the work item's linked pull request from the Teamwork Graph, so Bitbucket runs get the "main before your PR" proof too.
- A DevOps Builds tab integration.
- Repo-level settings for the issue thresholds.
- More CI sources (GitLab, Jenkins) through the same one-`curl` ingest.
- Linking each cause Document to the pull requests it affected, not only to work items.

## Built with
forge, jira, teamwork-graph, rovo, forge-sql, forge-kvs, typescript, react, atlaskit, ui-kit, vite, vitest, fast-check, docker, claude, github-actions, bitbucket-pipelines

## Try it out links
- `<INSTALL_LINK>` (install on your Jira Cloud site)
- https://github.com/ArvindVivek/why-red (source, MIT)
- https://github.com/ArvindVivek/why-red/blob/main/docs/judge-guide.md (judge guide)

## Video demo link
`<YOUTUBE_URL>` (public, under 3 minutes)

## How it meets the technology requirement
- Why Red is an Atlassian Forge app on Jira (`manifest.yml`).
- It integrates with **Jira** (a `jira:globalPage`, a `jira:issueContext` panel, and the Jira REST API for issues, comments and search), the **Teamwork Graph** (a `graph:connector` that writes cause Documents with `@forge/teamwork-graph` `setObjects`, `src/graph/sync.ts`) and **Rovo** (a `rovo:agent` with one `action`, `src/rovo/whyRed.ts`).
- It runs on Forge services: a `webtrigger` for CI input, async queues, scheduled triggers, Forge SQL and KVS.

## Testing instructions for judges
Steps 1 to 6 work on any Jira Cloud site; you need to be a Jira admin to load the sample. Step 7 needs Rovo on the site.
1. **Install.** Open `<INSTALL_LINK>`, press **Get app**, choose your site and press **Install**. Approve the permissions (Jira, Teamwork Graph, app storage, personal data reporting, and one outside domain for the optional AI).
2. **Load the sample week.** In Jira, open **Apps → Why Red** and press **Load sample week**. It takes about 15 minutes; a strip at the top shows each step, and you can leave and come back. You should see **135 red builds → 6 causes → 5 Jira issues + 1 banner**, and "one issue per test would file 39". It makes a project **Shop (sample)** (key SHOP) with 10 sample work items, SHOP-1 to SHOP-10; causes are filed as SHOP-11 and up.
3. **See a cleared build.** Open **SHOP-1** ("Coupon field"). In the right column, below Details, the **Why Red** panel says **Not your change**; expand it for the evidence run. (A new site may show a Quickstart panel; **Dismiss Quickstart** gives more room.)
4. **See an uncleared build.** Open **SHOP-5** ("Tax rounding"). The panel says **Possibly yours** with the first failing commit.
5. **Send one more failure.** On the Why Red page, open Setup → Sample data and press **Send one more failure**. Within a few minutes it becomes a comment on its cause's issue, not a new issue.
6. **Try your own log and AI off.** Paste any failed CI log into **Check a log**; nothing is written to Jira. Then switch Setup → **AI titles and merging** to **Rules only**: everything still works.
7. **Turn on search (Rovo sites, org admin, once).** Go to **Atlassian Administration → Connectors → Add connector**, choose your site, pick **Why Red causes** and press **Connect** (any nickname). Causes are sent within the hour. Then search Rovo for `tsc command not found`: the cause shows with its key SHOP-12. Open **Rovo → Agents → All agents → Why Red** and ask "Why is the build red on SHOP-1?". **Without Rovo**, the site shows "Not available" in the connector picker and the Why Red page keeps "Connect to turn on search"; everything else works.
8. **Hold-out week.** Setup → Sample data → **Load hold-out week** scores the frozen rules on logs they never saw; the result shows in Proof under "New week".
9. **Clean up.** Setup → Sample data → **Remove sample data** → **Remove** deletes the SHOP project, its issues and the sample Documents.

The full guide: https://github.com/ArvindVivek/why-red/blob/main/docs/judge-guide.md

## What data is sent outside Atlassian
- **When:** only when AI is on (the default), and only for borderline groups and cause titles.
- **What:** the **redacted**, cleaned error line, the top 3 stack frames and at most two log excerpts of 2 KB or less each are sent to Anthropic (`api.anthropic.com`).
- **Redaction:** secrets are removed before anything is stored or sent (AWS keys, GitHub and Slack tokens, bearer tokens, passwords in URLs and settings, private keys, JWTs).
- **Never sent:** Jira content, user names or emails. The CI payload has no author fields at all.
- **Rules only:** with AI set to "Rules only", nothing leaves Atlassian.
- **Retention:** only a redacted 4 KB excerpt per failure is stored, and it is kept 30 days.
- **Search visibility:** when connected, cause summaries in the Teamwork Graph are visible to everyone on the site. The Connect card says so.

## Image gallery (3:2, upload in this order)
Captured with the footage (Dec 15 to 17) on one-atlas-jjei, Quickstart closed, no other apps' chats in view:
1. SHOP-1 "Not your change" with the evidence expanded.
2. SHOP-5 "Possibly yours".
3. The Why Red page: the count line and the cause list.
4. Rovo Search for "tsc command not found" showing the cause with SHOP-12.
5. The Why Red agent answering from Agents → All agents.
6. The Proof card with the sample week and hold-out week scores.

## Additional info
| Field | Value |
|---|---|
| Submitter type | Individual |
| Started | 11-28-26, new project (first commit 2026-11-28, inside the submission period) |
| Platforms | Atlassian Forge (Jira Cloud, Teamwork Graph, Rovo) |
| License | MIT, https://github.com/ArvindVivek/why-red/blob/main/LICENSE |
| Country, eligibility, terms | Owner |
