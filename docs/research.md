# Same Cause: research

Researched 2026-11-27 (planning repo) and 2026-11-28 (this pass). Every claim carries a label:
- **VERIFIED**: read on the primary source. The note says who read it and when.
- **SNIPPET**: read in a search result or by an earlier agent, and not rechecked on the full page.
- **INFERRED**: our own reasoning or estimate. It is never presented as fact.

Planning sources (read-only, outside this repo): `../codegeist-2026/docs/entries/flake-atlas.md`, `../codegeist-2026/docs/research/review-flake-atlas.md`, `../codegeist-2026/docs/10-final-ideas.md` (sections 1, 4, 5, 6, 8), `../codegeist-2026/docs/research/market-size.md` (section 4).

**One sentence, one user (review, required change 3):** "Your build is red. Same Cause tells you whether it is your change, and files one Jira issue for the real cause instead of forty."

---

## (a) The problem

### A developer's red build gives them no answer to "Is it me?"
When a build goes red, the developer cannot tell whether their change broke it, whether something shared broke (a runner image, a registry, a test that fails at random), or whether a teammate already filed it. So they rerun, open a duplicate bug, or spend an hour on a failure that is not theirs.

| # | Case | Source | Label |
|---|------|--------|-------|
| P1 | **At Atlassian:** flaky tests caused "as much as 21%" of Jira Frontend master build failures. Jira Backend reruns waste "over 150,000 developer hours per year". Atlassian's internal tool, Flakinator, files a Jira ticket **per test** | [Atlassian Engineering, Dec 8, 2025](https://www.atlassian.com/blog/atlassian-engineering/taming-test-flakiness-how-we-built-a-scalable-tool-to-detect-and-manage-flaky-tests) | VERIFIED (review, 2026-11-27) |
| P2 | Failed main-branch builds at Atlassian wasted about 120 hours of **build time** (not developer time) per project per year, 2021–2023 | Hong et al., [arXiv 2402.09651](https://arxiv.org/abs/2402.09651) | VERIFIED (review) |
| P3 | Flaky-test handling takes at least 2.5% of productive developer time on an industrial project | Leinen et al., "Cost of Flaky Tests in Continuous Integration", IEEE ICST 2024, pp. 329–340 | SNIPPET (planning `stats-verified.md`, row 24) |
| P4 | At Google, about 1.5% of test runs are flaky, and about 84% of pass-to-fail transitions involve a flaky test | [Google Testing Blog, 2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html) | VERIFIED (planning) |
| P5 | Of 335 developers, 51% meet flaky tests weekly; lost trust in CI is the top harm | Gruber and Fraser, ICST 2022, [arXiv 2203.00483](https://arxiv.org/abs/2203.00483) | VERIFIED (planning) |
| P6 | Teams hitting any flakiness rose from 10% to 26% between 2022 and 2025 | [Bitrise Mobile Insights 2025](https://www.bitrise.io/blog/post/bitrise-mobile-insights-report-defines-new-benchmarks-for-app-velocity-and-performance) | SNIPPET |
| P7 | In GitHub Actions, 67.73% of rerun builds showed flaky behavior across 51.28% of 1,960 Java projects. The top causes were flaky tests, network issues and dependency resolution, so two of the top three are not test bugs | [arXiv 2602.02307](https://arxiv.org/abs/2602.02307) | SNIPPET (read by the enhancer, not rechecked) |
| P8 | An Intel CI lead framed the daily job as "is this failure new, or an already-reported bug?", with "hundreds of test failures a day" | [FOSDEM 2026 slides](https://fosdem.org/2026/events/attachments/GCG83H-ai-based_failure_aggregation/slides/267609/fosdem_20_gpqs6ad.pdf) | VERIFIED (planning) |

### One cause shows up as many red builds
| # | Case | Source | Label |
|---|------|--------|-------|
| P9 | 75% of flaky tests belong to a cluster that fails together, with 13.5 tests per cluster on average, mostly from networking and unstable outside dependencies. **Limit, said out loud:** 24 Java projects, and each cluster is **inside one project**. It proves that filing one issue per test over-counts. It does not measure clusters across repos | Parry et al., EASE 2025, [arXiv 2504.16777](https://arxiv.org/abs/2504.16777) | VERIFIED (review) |
| P10 | **A cross-repo outbreak just happened.** GitHub moved `ubuntu-latest` from 24.04 to 26.04 between Oct 19 and Nov 19, 2026, warning that "the migration may break builds that rely on tools, packages, or versions that changed" | [GitHub changelog](https://github.blog/changelog/2026-09-17-ubuntu-26-generally-available-and-latest-migration) | VERIFIED (planning, 2026-11-27) |
| P11 | The 26.04 image dropped globally installed `typescript`, `webpack`, `gulp`, `grunt`, `lerna` and others, plus Mercurial, miniconda and pulumi | [actions/runner-images #14226](https://github.com/actions/runner-images/issues/14226) | VERIFIED (planning, 2026-11-27) |
| P12 | Docker Hub returns 429 when pull limits are hit and tells users to "check for broken CI/CD pipelines" | [Docker docs](https://docs.docker.com/docker-hub/troubleshoot/) | VERIFIED (planning) |
| P13 | Red Hat's Pipeline Failure Analyzer **skips ticket creation for transient and cascade groups**, keeps AI to 1 of 5 stages, uses 22 error regexes, and diagnosed 110 production failures | [Red Hat Developer, Sep 29, 2026](https://developers.redhat.com/articles/2026/09/29/how-we-cut-ci-failure-triage-from-hours-to-minutes-using-ai) | VERIFIED (planning) |
| P14 | GitHub cut commits with a flaky red build from about 9% to under 0.5% by detecting flakes, scoring impact and auto-opening one issue | [GitHub Engineering](https://github.blog/engineering/infrastructure/reducing-flaky-builds-by-18x/) | SNIPPET (enhancer) |

### What we do not claim
- **No forum groundswell.** The enhancer found no large recent Hacker News or Reddit thread. The evidence is engineering blogs and papers. (VERIFIED absence, planning, 2026-11-27)
- **We did not invent grouping.** Trunk, Datadog, Block and Red Hat group failures today (see section c). Never claim grouping as new.
- **"No Jira app files one issue per shared cause" is false** and was removed on 2026-11-27. ShipProof and Déjà-vu CI both do it (section c).

### What the developer actually needs (INFERRED from P1, P5, P8, P13)
1. One answer on their own Jira work item: "Not your change" or "Possibly yours", with the reason.
2. That answer must never be a guess. A wrong "Not your change" on a real regression hides the bug, which is the most costly mistake this product can make.
3. Shared causes filed once, outages not filed at all until they keep coming back.

---

## (b) Market

| Fact | Source | Label |
|------|--------|-------|
| Atlassian has 300,000+ customers. Jira is used by 46% of Stack Overflow 2025 respondents. Not all have CI or enough red builds to pay | planning `market-size.md` section 4 | VERIFIED (300k); SNIPPET (46%); INFERRED (share with CI) |
| CI tools market 2025: narrow "continuous integration tools" about $1.32B–$1.67B; broad CI/CD platforms $5.8B, $10.38B or $16.97B depending on the analyst (8x range by scope) | Mordor Intelligence, Next Move and others, via `market-size.md` | SNIPPET, analyst estimates |
| Datadog Test Optimization: from $20 per committer per month billed annually, $29 on demand | [Datadog pricing](https://www.datadoghq.com/pricing/?product=test-optimization) | VERIFIED (planning) |
| BuildPulse: $99, $249 and $499 per month | [BuildPulse pricing](https://buildpulse.io/pricing) | VERIFIED (planning) |
| Trunk: free up to 5 committers; the paid rate is ambiguous on its page | [Trunk pricing](https://trunk.io/pricing) | VERIFIED, ambiguous |
| Worked example: a 50-developer team at 2.5% (P3) loses about 1.25 developer-years a year, about $190,000 at a $150,000 loaded cost | computed in `market-size.md` | INFERRED |
| Suggested price: $300–$1,000 per year at 50–100 users, far below Datadog ($12,000 a year at 50 committers) | `market-size.md` | INFERRED |

**Honest read:** this is the weakest revenue case of the four portfolio entries. Dev tools are the most crowded category, and a free tier exists elsewhere (Trunk). The pitch leans on Impact (Atlassian's own 150,000 hours) and Innovation, not on market size. (INFERRED)

---

## (c) Rival teardown

### How we searched (2026-11-28, read-only)
- **GitHub repo search** (created after 2026-09-01): "codegeist ci", "codegeist flaky", "codegeist build failure", "codegeist teamwork graph", "forge graph:connector". **GitHub code search:** `"graph:connector" filename:manifest.yml`. The planning pass searched all 370 "codegeist" repos by lane on 2026-11-27.
- **Atlassian Marketplace REST search** (`/rest/2/addons?text=`): "flaky", "ci failure", "build failure", "root cause ci", "test failure", "pipeline failure".
- **Web:** vendor docs for Trunk, Datadog, Bitbucket, Block and Red Hat (planning pass), plus the Teamwork Graph and Forge docs (this pass).
- **Not searchable:** the Devpost gallery is hidden until judging. Private repos are invisible. Assume at least one more rival we cannot see. (INFERRED)

### Contest rivals in the CI-failure lane (all VERIFIED from READMEs, 2026-11-28)
1. **[Déjà-vu CI](https://github.com/Tradoooo/deja-vu-ci)**: created Nov 10, last push Nov 14. **This is the closest rival, and it is closer than the planning docs said.**
   - **Shape:** "a pair of Atlassian Forge apps for Bitbucket Pipelines". A *Sensor* app (masks secrets, forwards error blocks) is paired by a secret with a *Brain* app (diagnoses, tickets, UI, Rovo agent, MCP actions). It also has a "universal entry" script for any CI, behind a per-project key.
   - **Diagnoses:**
     - Known flaky: "seen 17 times on 9 branches, ticket PAY-88. Probably unrelated to your PR."
     - Already seen, already fixed: "Same error on 3 November on `main`, fixed by Marie in `abc123`… Your branch predates that fix."
     - New (suspect changed files).
     - Infrastructure: "6 other repositories have failed the same way for 10 minutes."
     - An "uncertain" verdict when confidence is below a threshold.
   - **Other features:** an outbreak incident (CI-15), a cost tab with CI minutes lost (CI-14), Forge SQL, Rovo agent plus 6 MCP actions, `jira:issueContext` (as text for Rovo) plus `jira:issuePanel`, a browser replay site, and 336 tests.
   - **Score:** 100% grouping on a 100-failure labeled corpus that it was tuned on. It has no hold-out.
   - **Gaps:**
     - Its "unrelated to your PR" verdict is a probability ("Probably"). It does not name a run that cannot contain the change.
     - It needs two apps plus a pairing step.
     - No `graph:connector`.
     - Its README marks several Bitbucket platform points as not yet validated.
2. **[ShipProof](https://github.com/praveen1210/shipproof)**: created Nov 25, deployed, last pushed Nov 26.
   - **Its headline:** "CI failure triage and noise-free release evidence for Jira, built on Atlassian Forge, Rovo, MCP and Teamwork Graph." So judges will see it as a Teamwork Graph entry too, even though its graph use is an optional read that is off by default (VERIFIED from its README, 2026-11-28).
   - **What it does:**
     - Ingests Cucumber, JUnit and Playwright *results* (not raw logs) from Jenkins, Azure DevOps and GitHub Actions.
     - A 33-rule signature classifier sorts failures into product defect, test maintenance, environment, flaky or unclassified.
     - Each cluster is linked to one bug by a `sp-sig-<hash>` label.
     - Release readiness scores per fix version.
     - Rovo agent, 5 MCP tools, `jira:issuePanel` (one click deep), 109 tests.
     - The issue panel on a story shows "Failing – product defect", the category per scenario, a 10-run history strip and the linked bug. It says what kind of failure it is, not whether this developer's change caused it.
   - **It already has a hold-out:** 32 messages, 75% correct and 0% wrong, against 100% on its 153-message tuning set. So "we have a hold-out" alone is **not** unique.
   - **Gaps:**
     - No per-developer verdict: the panel gives a failure category, not "is it my change" with a named run.
     - A Teamwork Graph *read*, off by default and unverified.
     - No `graph:connector`.
     - Its demo is "24 failures → 6 clusters" in one project.
3. **[FlakeLens](https://github.com/FERBIN12/flakelens)** ([Devpost](https://devpost.com/software/flakelens)), MIT, created Nov 17.
   - **What it does:**
     - A JUnit web trigger.
     - A flaky, broken or healthy verdict **per test**, with reasons.
     - KVS storage and a UI Kit global page.
     - A Rovo agent with 4 actions, plus `rovo:mcp` with 3 tools, verified from an outside client.
     - One issue per test, with a comment instead of a duplicate.
     - 12 real JUnit reports as sample data; 16/16 tests.
   - **Roadmap:** issue panel, auto-close, per-branch views, quarantine.
   - **Gaps:** no grouping across tests, no non-JUnit logs, no graph.
4. **Adjacent, not in the lane:** [Agent Foreman demo](https://github.com/kd444/foreman-demo-app) (CI browser tests as acceptance proof). [ContextBridge](https://github.com/alphonshhhomenicmtu/contextbridge-codegeist) (incident-to-PR context; its README says "The manifest does not call the Teamwork Graph API"). Release-readiness entries ShipGuard AI, ShipCheck, ShipSignal (release scoring, not build failures).
5. **Past contests:** FaiLED (Codegeist 2024) and [BitPulse](https://devpost.com/software/ai-pipeline-health-for-bitbucket) (Codegeist 2025) were CI root-cause dashboards. Neither placed. (VERIFIED, planning)

### The Teamwork Graph bonus field (VERIFIED, GitHub code search, 2026-11-28)
About 10 contest repos declare `graph:connector` in a manifest:
- Vigie, Vouch, Stakes, Sprint Sentinel, ForgeGraph Sentinel, Precedent, 72 Hours, Evidence Pack, DORA Incident Desk, R155 Desk.

**None of them is in the CI-failure lane.** The bonus is contested, so our graph surface must be deep and visible (design.md section 6), not a checkbox. (INFERRED)

**Writing documents is the baseline, not the edge (VERIFIED from Vouch's README, manifest and `app/src/twg.js`, 2026-11-28):**
- [Vouch](https://github.com/arshdwani/vouch) writes approved answers as `atlassian:document` through its own `graph:connector`, which is exactly our write pattern.
- It also **reads** the graph: `asUser().requestTeamworkGraph()` with curated queries (page contributors, a user's teams) and scopes `read:graph:page:confluence`, `read:graph:user:atlassian` and `read:graph:team:atlassian`. Its README calls this "Teamwork Graph: read and write".
- So "we write one Document per cause" does not win the bonus alone. Our depth is in design.md section 6: a link from every affected work item to its cause, versioned updates when a cause is fixed, removal with the sample data, the full Connect lifecycle, and one optional read (design 6.7). If the read does not ship, the submission says we write only.
- **Reading the graph from Forge** (community posts, 2026-11): calls run as the current user only; scopes are moving to per-object-type names; a missing scope gives an empty result, not an error; older Cypher examples are refused in favor of persisted queries; and some sites return "User is not permitted to query this organization" intermittently. The Teamwork Graph read API is an early access program. (Search summaries of [call the Teamwork Graph API](https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/) and [community threads](https://community.developer.atlassian.com/t/reading-the-teamwork-graph-api-from-a-forge-rovo-agent-the-failures-that-return-http-200-or-an-empty-list/103629); NOT CHECKED against the reference.)

### Products outside the contest
| Product | What it does | Gap we fill | Label |
|---|---|---|---|
| [Trunk CI Autopilot](https://docs.trunk.io/ci-autopilot/overview/use-ci-autopilot/understand-root-cause-analysis) | Groups failures sharing a root cause into one PR comment ("Instead of getting 15 separate comments…"). Its Jira tickets are [per test](https://docs.trunk.io/flaky-tests/management/ticketing/automatic-ticketing) | No per-cause Jira issue, no verdict on the Jira work item, separate SaaS | VERIFIED (planning) |
| [Datadog CI failure analysis](https://docs.datadoghq.com/continuous_integration/guides/use_ci_jobs_failure_analysis/) | AI labels each failed job by domain and subdomain across many CIs "to identify the most recurrent errors" | No Jira link mentioned; $20+ per committer per month | VERIFIED (planning) |
| [Block Engineering](https://engineering.block.xyz/blog/actionable-ci), Feb 23, 2026 | AI groups similar issues across failing jobs ("A single broken import can cause 15 test suites to fail… With grouping, they see one") | Internal tool | VERIFIED (planning) |
| Red Hat Pipeline Failure Analyzer (P13) | Groups failed jobs inside one pipeline run; no ticket for transient groups | Internal; inside one run only | VERIFIED (planning) |
| Bitbucket Tests [flaky detection](https://www.atlassian.com/blog/bitbucket/introducing-flaky-test-detection-in-bitbucket-tests), [fix-flaky-test agent](https://www.atlassian.com/blog/bitbucket/fix-flaky-tests-with-ai-within-bitbucket) | Per test, Bitbucket Pipelines only. "Link pipeline failures to flaky tests for quick root cause analysis" is listed as future work | Per cause, any CI, **including** Bitbucket. Pitch: "works with Bitbucket too", never "for teams not on Bitbucket" | VERIFIED (planning) |
| [Rovo Chat for Pipelines](https://www.atlassian.com/blog/bitbucket/rovo-chat-now-understands-bitbcket-pipelines), [Pipelines Troubleshooter](https://support.atlassian.com/bitbucket-cloud/docs/pipelines-troubleshooter-fixing-failed-steps-using-agentic-pipelines/) | One run or one step at a time | Many runs, one cause | VERIFIED (planning) |
| **Marketplace** (REST search, 2026-11-28): BuildPulse, Cypress for Jira, Currents for Jira ("turns Playwright CI test failures into actionable items"), Testream, Playwright/Cypress/Appium Results for Jira (Orbit), M00N Report, Qase for Rovo; CircleCI, Harness, Build Beacon and Bitbucket Pipelines for Jira (build status) | Per-test reporting, or build status shown on the work item | None gives a verdict on the work item, groups by cause across repos, or writes to the graph. Spot check from listing text, not hands-on | VERIFIED (listing text); INFERRED (no grouping inside) |

### Feature table (capabilities as rows)
Legend: **Yes** / **No** / **Partly** (explained) / **?** (not stated in the source we read).

| Capability | **Same Cause** | Déjà-vu CI | ShipProof | FlakeLens | Trunk | Datadog | Bitbucket (Tests + Rovo) | Marketplace per-test apps |
|---|---|---|---|---|---|---|---|---|
| Verdict on the developer's own Jira work item | **Yes**: status lozenge in the issue sidebar, plus a panel (spike SC2) | Partly: issue context text plus a panel | Partly (an issue panel shows the failure category on the story; no "is it my change" answer) | No | No (PR comment) | No | No | No |
| "Not your change" backed by a **named run that cannot contain the change** | **Yes**: a rule, with an evidence line and run link | Partly: "predates that fix" is factual; "unrelated to your PR" is "Probably" | No | No | No | No | No | No |
| Safe default when there is no proof | **"Possibly yours" plus the first failing commit** | "Uncertain", shows facts | n/a | n/a | n/a | n/a | n/a | n/a |
| Reads raw build logs, not only test reports | **Yes** (last 64 KB) | Yes | No (test results) | No (JUnit) | Yes | Yes | Yes | No |
| Groups failures across tests by shared cause | **Yes** | Yes | Yes | No | Yes | Partly (labels) | No | No |
| Groups the same cause across repos | **Yes** | Yes ("6 other repositories") | ? | No | ? | Yes | No | No |
| Issue rules by kind (an outage gets a banner, not a ticket, until it recurs on 3 days) | **Yes** | Partly (outbreak opens one incident ticket) | No (one bug per cluster) | No (per test) | No (per test) | No Jira | No | No |
| Writes causes into the Teamwork Graph, findable in Rovo Search | **Yes** (Document per cause, linked to Jira issues) | No | No (optional read only) | No | No | No | No | No |
| Hold-out scored with **frozen rules** | **Yes**: a whole hold-out week of runs, `rules_hash`, published as it comes out | No (100% on the tuned set) | Partly: a 32-message hold-out, 75% | No | n/a | n/a | n/a | n/a |
| Verdict-safety metric (wrong "Not your change" must be 0) | **Yes**, a test fails the build | No | No | No | n/a | n/a | n/a | n/a |
| Paste any log and see the match | **Yes** | Partly (browser replay of its engine) | ? | No | No | No | Partly (Rovo chat, one run) | No |
| Setup | **One app, one `curl` step** (GitHub Actions and Bitbucket snippets) | Two apps plus pairing, or a script | One app plus uploader | One app plus a curl | SaaS plus uploader | SaaS | Built in | Varies |
| AI's role | Two small jobs; a rules-only mode; AI never sets kind, verdict or issue | Forge LLM fallback | ? | ? | AI root cause | AI labels | AI agent | Varies |
| Rovo | Agent plus 1 action (same verdict as the panel) | Agent plus 6 MCP actions | Agent plus 5 MCP tools | Agent plus MCP (3 tools) | No | No | Rovo Chat | Qase for Rovo |
| Price | Free (contest) | Free | Free | Free | Free up to 5 committers | $20+/committer/month | Bundled | $99+/month (BuildPulse) |

### Why ours wins (each difference is demonstrable in the video and on the judge's site)
1. **Proof, not probability.** "Not your change" appears only when the same failure also hit a run that *cannot* contain the developer's change: a `main` run before their PR opened, a `main` run while their PR was still open, or another PR to `main` that shares none of their commits. The evidence line names the run and links it. With no proof, the verdict is "Possibly yours" plus the first failing commit. Déjà-vu CI says "Probably unrelated". We say "Also failed on main at 09:58 (run 4412), before your PR was opened."
2. **The answer is where the developer already looks.** A status lozenge on the work item's sidebar section (spike SC2), not a dashboard, a separate app, or a click into a panel.
3. **Causes live in the Teamwork Graph.** Each cause is one `atlassian:document` linked to its Jira bug and to every affected work item, so Rovo Search and Rovo Chat find "npm registry timeouts" across the site. No CI rival writes to the graph.
4. **A score we could not have tuned.** Week B is captured *after* `rules_hash` is frozen, by an agent that never saw the patterns, with ground truth written before the first scoring run. It also has a verdict-safety metric: wrong "Not your change" must be 0, and a unit test fails the build otherwise. ShipProof's hold-out is 32 messages, and Déjà-vu CI scores itself on its tuning set. The limit, said on the page: "We chose the hold-out causes; the rules were frozen before any of its logs existed." It holds out the logs, not the choice of causes.
5. **Issues by kind, the way Red Hat does it.** A regression gets a bug naming commit X at its 2nd failure. An outage gets a banner, and a bug only after 3 separate days. A one-off flake gets nothing. The live count shows it: "about 40 per-test issues vs 5 Jira issues and 1 banner" (expected shape; real numbers come from the data).
6. **One app, one `curl`.** GitHub Actions and Bitbucket Pipelines snippets, against Déjà-vu CI's two apps plus pairing.

### Where a rival beats us, and what we do about it
| Rival strength | Our response |
|---|---|
| Déjà-vu CI's **cost tab** (CI minutes lost) and **cross-repo outbreak** detection | We match the outbreak with the outage banner ("npm registry timeouts in 4 repos since 09:10"). We do not build a cost tab: the review cut "rerun hours avoided" estimates as unprovable. Instead we show the issue count against the per-test baseline, which is measured |
| Déjà-vu CI's **"already fixed on main, your branch predates the fix"** | We add the same hint, and ours is provable: when a regression cause later passes on `main`, the verdict's next step reads "Fixed on main at commit Y. Update your branch." (design.md section 4.4) |
| Déjà-vu CI and FlakeLens have **MCP tools**; FlakeLens verified them from an outside client | MCP is cut from our demo path (review section 7). Our Rovo action returns the identical rule-based verdict. We do not compete for the MCP bonus |
| ShipProof's **release readiness** per fix version | Out of scope. We answer one question for one user |
| Déjà-vu CI has **336 tests** and ShipProof **109 tests at 97.9% coverage** | We report real counts, and our test suite includes the verdict-safety property test over every Week A and Week B run |
| Trunk and Datadog are full products (quarantine, retries, dashboards) | We do not compete on breadth. We are the Jira-native answer on the work item, plus the graph |
| FlakeLens could add grouping before Dec 22 | Our verdict rule, graph Documents, kind rules and hold-out week stay different. We cannot control it |
| Déjà-vu CI reads Bitbucket natively through its Sensor app (no YAML edit) | One YAML step is the price of supporting any CI with one app. The snippet is 6 lines, and the settings page has a copy button |

**Go condition 2 (from 10-final-ideas.md section 1) is partly at risk, honestly stated.** Déjà-vu CI already gives a fact-based "your branch predates that fix" and a probability-based "unrelated to your PR". Our claim must therefore be narrow and exact: **"the only one that proves 'Not your change' with a named run that cannot contain the change, defaults to 'Possibly yours', and writes causes into the Teamwork Graph."** The Dec 7 re-read decides. If Déjà-vu CI adds a graph connector *and* an evidence-run verdict by then, the entry is not built.

---

## (d) Proof of benefit (measurable claims and how we measure them)

| # | Claim | Metric | How measured | Target | Baseline |
|---|---|---|---|---|---|
| B1 | Fewer issues for the same failures | Jira issues filed vs the per-test count | `npm run eval -- --week A` and `--week B`: count our create actions and count distinct (repo, test) failures plus failing jobs with no test name | At least 5x fewer issues on Week A | A per-test tool (Flakinator, Trunk, FlakeLens, BuildPulse model) |
| B2 | Grouping is right on data it never saw | Pairwise precision and recall; causes found (n of 5) | Week B scored once with the frozen `rules_hash` against a truth file written before scoring | P ≥ 0.90, R ≥ 0.80, published as it comes out | Exact-signature-only grouping, scored on the same truth |
| B3 | "Not your change" is never wrong | Count of wrong "Not your change" verdicts | Truth file marks, per PR run, whether the developer's branch introduced the cause. A unit test fails the build if any is wrong | 0 on Week A and Week B | n/a (rivals publish no such number) |
| B4 | The verdict actually helps | Coverage: share of PR-branch red runs caused by something else that get "Not your change" | Same truth file | ≥ 80% on Week A; report the Week B number as it is | 0% (no verdict today) |
| B5 | Outages do not flood Jira | Issues filed for outage causes seen on fewer than 3 days | Week A truth | 0 | Per-test tools file one per test |
| B6 | The answer arrives fast | Seconds from CI post to the lozenge's verdict being stored | Timestamp in `sc_run.received_at` vs `sc_verdict.computed_at` on the dev site, p95 over a 50-post burst (spike SC3) | p95 ≤ 60 s | n/a |
| B7 | AI is cheap and optional | AI calls and dollars per 100 failures; rules-only works | `kit_ai_call` rows; acceptance check 10 | ≤ $0.05 per 100 failures; 0 calls in rules-only mode | n/a |
| B8 | A judge can try it fast | Minutes from install link to the first verdict on a fresh site, following only the judge guide | Timed on Dec 12–14 fresh-site install | ≤ 10 minutes, including the Connect click | Déjà-vu CI needs two installs plus pairing |

All targets are tuning goals, not promises. The page and the video show the measured numbers, including any miss. (INFERRED targets)
