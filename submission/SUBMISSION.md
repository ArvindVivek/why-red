# Submission: Why Red (YouTube and Devpost)

Atlassian Codegeist 2026, category Apps for Software Teams. Deadline: Tuesday, December 22, 2026, 12:00 pm Pacific Time.

Copy each field as is. The sample-week numbers were read from a fresh install on December 5, 2026 and match `eval/results/weekA.*.json`. The gate was 844 tests passed and 1 skipped in 58 files.

Everything to upload is in this folder, `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission`.

| File | Where it goes |
| --- | --- |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/why-red-demo.mp4` | YouTube video, no burned-in captions. **Waiting on the voice recording.** It lives only on the MacBook Pro and is gitignored |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/why-red-demo.srt` | YouTube captions. **Waiting on the voice recording** |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/youtube-thumbnail.png` | YouTube thumbnail, 1280x720 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/devpost-thumbnail.png` | Devpost thumbnail, 3:2 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/gallery-01.png` | Devpost gallery 1, the hero, 2400x1600 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/gallery-02.png` | Devpost gallery 2, features, 2400x1600 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/gallery-03.png` | Devpost gallery 3, architecture, 2400x1600 |
| `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/gallery-04.png` | Devpost gallery 4, how it was tested, 2400x1600 |

## Before you submit

- [ ] Record the voice, render the film (3:00 or less), and put the mp4 and srt in this folder.
- [ ] Fill in the chapter times in the YouTube description.
- [ ] Upload to YouTube as Public, check the link signed out, then paste the URL into Part 2.
- [ ] Paste the install link into the Devpost form only, never into this repo, after testing it signed out.
- [ ] Paste the live Devpost form's questions to Claude, so the fields marked "waiting for the owner's paste of the form" can be finished.
- [ ] Tick the eligibility and terms boxes and submit (only you can do this).

Copy rules for any later edit: never claim Why Red is the first or the only tool that groups failures. Describe the sample as "real failure logs from eight sample repos, replayed as one week", and say that the Docker Hub 429 is simulated. Say "fails at random", not "flaky", except when citing Atlassian's own figure.

# Part 1: YouTube

**Title** (100 characters max)

```
Why Red: did my change break the build? A Jira app that answers with proof (Codegeist 2026)
```

**Description**

```
Why Red is a Jira app that tells you whether a failed build was caused by your change. It says "Not your change" only when it can point to the same failure on a run that can't contain your code, and it files one Jira issue for each real cause.

The film follows a sample week of 135 failed builds that come down to 6 causes. The logs are real failure logs from eight sample repos, replayed as one week, and one cause (a Docker Hub rate limit) is simulated and labeled that way.

Chapters (times waiting on the voice recording):
0:00 A red build
--:-- What reruns cost
--:-- SHOP-1: not your change
--:-- SHOP-5: possibly yours
--:-- The week in numbers
--:-- One cause, 41 failures
--:-- One comment, no extra ticket
--:-- A banner or a bug
--:-- Teamwork Graph and Rovo
--:-- Check a log, with AI off
--:-- The proof
--:-- Try it

Try it: the install link is on the Devpost page.
Source: https://github.com/ArvindVivek/why-red

Built for Atlassian Codegeist 2026.

On a second week of logs that the rules had never seen, it found 4 of 5 real causes and gave no wrong "Not your change" answers.
```

**Tags** (one comma-separated line)

```
atlassian, codegeist, codegeist 2026, forge, jira, teamwork graph, rovo, rovo agent, ci, continuous integration, flaky tests, build failures, github actions, bitbucket pipelines, typescript
```

**Settings**

- Thumbnail: `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/youtube-thumbnail.png`
- Made for kids: No
- Altered or synthetic content: No (real recordings and a real voice)
- Category: Science & Technology
- Captions: Subtitles > Add language > English > Upload file > "With timing" > `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/why-red-demo.srt`
- Visibility: Public (the rules need a public video under 5 minutes; never Private)

# Part 2: Devpost

## 1. Project overview

**Project name** (60 characters max)

```
Why Red
```

**Elevator pitch** (200 characters max)

```
A Jira app that tells developers whether a failed build was caused by their change, shows the proof, and files one issue for each real cause instead of one per failing test.
```

**Thumbnail** (3:2, 5 MB max): `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/devpost-thumbnail.png`

## 2. Project details

**About the project**

```markdown
## Inspiration
When a build fails on your pull request, the first thing you want to know is whether you broke it. Often you didn't, but you can't tell from the log, so you rerun it and wait. Atlassian's own engineers wrote that [flaky tests](https://www.atlassian.com/blog/atlassian-engineering/taming-test-flakiness-how-we-built-a-scalable-tool-to-detect-and-manage-flaky-tests) caused up to 21% of master build failures in Jira Frontend, and that reruns waste over 150,000 developer hours a year.

Filing a ticket for every failing test doesn't help much either. One [study](https://arxiv.org/abs/2504.16777) found that 75% of flaky tests fail in clusters that share a cause, so you end up with a pile of tickets about the same problem.

## What it does
Why Red adds a panel to your Jira work item that says either "Not your change" or "Possibly yours". It says "Not your change" only when the same failure also happened on a run that can't contain your code, for example on main before your pull request was opened. It names that run so you can check it. Without that proof it says "Possibly yours" and shows the first commit that failed.

It also groups failures by cause and files one Jira issue for each. An outside outage gets a banner first, and it becomes a bug only if it keeps coming back. Later failures are added as a comment on the issue that already exists. In the sample week, 135 failed builds became 6 causes, with 5 Jira issues and 1 banner. One issue per failing test would have made 39.

Each cause is also written to Atlassian's Teamwork Graph, which is the data behind Rovo Search, so anyone on the site can search for an error and find its cause. There's a Rovo agent as well, and you can ask it "Why is the build red on SHOP-1?".

## How I built it
It's a Forge app in TypeScript. One curl step in GitHub Actions or Bitbucket Pipelines sends the end of a failed log to the app. Why Red removes secrets, picks out the error line and turns it into a signature, so the same failure in two repos gets the same signature.

The rules that group failures and decide the verdict are plain code with no Forge imports, which means the same code runs in the app and in my tests. Claude has two small jobs, deciding whether two similar groups are the same cause and writing a readable title.

## Challenges I ran into
A wrong "Not your change" is worse than no answer, because someone would merge a real bug. So a match suggested only by AI never counts as proof, and I tested the verdict with 6 property tests that each try 1,000 random cases.

Getting honest test data took longer than I expected. I built small repos that really fail and ran them in Docker to capture the logs. One cause in the sample, the Docker Hub rate limit, is simulated and labeled that way.

Search needed care too, since everyone on the site can see what's in the graph. Why Red leaves out issue keys and error lines from any project that isn't open to the whole site.

## Accomplishments that I'm proud of
After tuning on the sample week I froze the rules, then had a second week of real failure logs captured with causes the rules had never seen. Why Red found 4 of the 5 real causes, made no wrong groupings and gave no wrong "Not your change" answers. It did miss one cause, and the app shows that score next to the better one.

I'm also happy that Rovo Search finds a cause on its own. Searching for "tsc command not found" brings up the cause and its issue, SHOP-12, without opening Why Red.

## What I learned
Proof is easier to trust than a confidence score. "This also failed on main before your pull request" is something you can check in one click, while a percentage leaves you guessing.

I also learned that failures which happen together often share a cause even when their error messages look different.

## What's next for Why Red
Bitbucket doesn't tell the app when a pull request was opened, so those builds miss out on the strongest kind of proof. I want to read the linked pull request from the Teamwork Graph to fill that gap, because more people would then get a clear "Not your change" instead of a maybe.

I'd also like to support GitLab and Jenkins. They can use the same curl step, so most of the work is in testing against their real logs. Teams differ in how much noise they can put up with, so I plan to let each repo choose how many failures it takes before an issue gets filed.
```

**Built with** (25 tags max)

```
forge, jira, teamwork-graph, rovo, forge-sql, forge-kvs, ui-kit, forge-custom-ui, atlaskit, typescript, react, vite, vitest, fast-check, docker, claude, github-actions, bitbucket-pipelines
```

**"Try it out" links**

- Source code: `https://github.com/ArvindVivek/why-red`
- Judge guide: `https://github.com/ArvindVivek/why-red/blob/main/docs/judge-guide.md`
- The install link is private. Put it in the form's own app link field (section 3), not here, unless the form has no such field.

**Image gallery** (upload in this order)

1. `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/gallery-01.png`: A Jira work item that says "Not your change", with the earlier run that proves it.
2. `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/gallery-02.png`: The main features: the verdict panel, one issue per cause, Rovo Search and the Rovo agent.
3. `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/gallery-03.png`: How it is built: a failed log comes in through one curl step, rules find the cause, and the result goes to Jira and the Teamwork Graph.
4. `/Users/arvind/Documents/Hackathons/Codegeist 2026/why-red/submission/gallery-04.png`: How it was tested: the sample week, and a second week of logs the rules had never seen, including the cause it missed.

**Demo video URL**: waiting for the YouTube upload.

## 3. Additional info (this hackathon's own questions)

The owner has not pasted the live form yet, so the exact wording of these questions is not known. The answers below come from the rules and the repo.

| Question | Answer |
| --- | --- |
| Submitter type | Individual |
| Country of residence | Owner fills this in |
| Project start date | 11-28-26 |
| New or existing project | New, started during the hackathon (first commit November 28, 2026) |
| Category | Apps for Software Teams |
| Bonus prizes | Best Teamwork Graph integration (main claim), and Best Rovo agent |
| Platforms | Web: Jira and Rovo, in the browser |
| App (install) link | Private. Paste from `/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/docs/install-links/why-red.txt` |
| App ID | `ed386fb7-b798-4cbd-924a-a26af1f93145` |
| Source code | `https://github.com/ArvindVivek/why-red` |
| License | MIT, `https://github.com/ArvindVivek/why-red/blob/main/LICENSE` |
| Any other question | Waiting for the owner's paste of the form |

**How it meets the technology requirement**

```
Why Red is a Forge app that works with Jira, the Teamwork Graph and Rovo.

In Jira it has a work item panel (manifest.yml:66) and a global page (manifest.yml:103), and it uses the Jira REST API for issues, comments and search. A Teamwork Graph connector (manifest.yml:50) writes one Document for each cause with setObjects from @forge/teamwork-graph (src/graph/sync.ts). In Rovo it has an agent (manifest.yml:76) with one action (manifest.yml:86, src/rovo/whyRed.ts). Build logs arrive through a Forge web trigger (manifest.yml:10), and the work runs on a Forge queue (manifest.yml:24) and scheduled triggers (manifest.yml:34). Data is stored in Forge SQL (manifest.yml:21) and KVS. The one outside host is api.anthropic.com, for the optional AI (manifest.yml:162).
```

**Bonus prize write-up: Best Teamwork Graph integration**

```
Why Red is a Teamwork Graph connector (graph:connector, key why-red-causes). It writes one atlassian:document for each cause of failed builds and links it to the Jira work items it affects and to its bug, so Atlassian's own Rovo Search can find a cause without opening Why Red. I checked this live: searching Rovo for "tsc command not found" finds the cause with its issue key, SHOP-12, and it worked for a user who is not an admin too.

It handles the whole life of a connection. Connecting sends every existing cause, updates carry increasing sequence numbers so an old write can't replace a newer one, an hourly sweep retries anything that failed, and the page shows a "Connect to turn on search" card until an admin connects it. Removing the sample data removes its Documents.

Everyone on a site can see what is in the graph, so a Document names issue keys and the error line only for projects that everyone can browse. For other projects it says "Filed (open Why Red to see the issue)". Why Red writes to the graph and doesn't read from it yet. The code is in src/graph: connector.ts, documents.ts, sync.ts and openProjects.ts.
```

**Bonus prize write-up: Best Rovo agent**

```
The Why Red agent has one action, why-is-my-build-red. You give it a work item key or a link to a build, and it returns the stored verdict with its evidence, so the answer matches the panel on the work item. Rovo's AI explains the verdict but never decides whether a build is yours. To open it, go to Rovo, Agents, All agents, Why Red. The code is in src/rovo/whyRed.ts.
```

**Testing instructions**

```
Steps 1 to 6 work on any Jira Cloud site, and you need to be a Jira admin to load the sample. Step 7 needs Rovo and an organization admin.

1. Open the install link, click Get app, choose your site, click Install and approve the permissions.
2. In Jira, open Apps, then Why Red, and click Load sample week. It takes about 15 minutes, and you can leave the page and come back. You should see 135 red builds, 6 causes, 5 Jira issues and 1 banner, and that one issue per test would file 39. It makes a sample project, SHOP.
3. Open SHOP-1 ("Coupon field"). In the right column, below Details, the Why Red panel says "Not your change". Expand it to see the run that proves it. If a Quickstart panel is in the way, dismiss it.
4. Open SHOP-5 ("Tax rounding"). The panel says "Possibly yours" and shows the first failing commit.
5. On the Why Red page, open Setup, then Sample data, and click Send one more failure. Within a few minutes it becomes a comment on the issue for its cause, with no extra issue.
6. Paste any failed build log into Check a log. Nothing is written to Jira. Then set AI titles and merging to Rules only in Setup, and everything still works.
7. To turn on search, go to Atlassian Administration, Connectors, Add connector, choose your site, pick Why Red causes and click Connect. Causes are sent within the hour. Then search Rovo for "tsc command not found" and the cause shows with SHOP-12. To try the agent, open Rovo, Agents, All agents, Why Red and ask "Why is the build red on SHOP-1?". On a site without Rovo the connector picker says "Not available", and the rest of the app works.
8. In Setup, Sample data, click Load hold-out week to score the frozen rules on logs they never saw. The result shows under Proof as "New week".
9. To clean up, go to Setup, Sample data, Remove sample data, then Remove.

The full guide: https://github.com/ArvindVivek/why-red/blob/main/docs/judge-guide.md
```

**Admin settings**

| Setting | Needed for | Where |
| --- | --- | --- |
| Connect "Why Red causes" | Rovo Search only | admin.atlassian.com > Connectors > Add connector > Why Red causes > Connect |
| Rovo on the site | Rovo Search and the agent | The rest of the app works without it |

**What data is sent outside Atlassian**

```
When AI is on, which is the default, Why Red sends text to Anthropic for two jobs: comparing two similar groups of failures and writing a cause title. It sends the cleaned error line, the top 3 stack frames and at most two log excerpts of 2 KB or less each. Known kinds of secrets, like access tokens, private keys and passwords in URLs, are removed before anything is stored or sent. Jira content, user names and emails are not sent. With AI set to Rules only, nothing is sent outside Atlassian.

The app stores a cleaned excerpt of up to 4 KB for each failure and keeps it for 30 days. Once search is connected, cause summaries can be seen by everyone on the site, and the Connect card says so.
```

**Judge notes** (put these in the judges-only field if the form has one, otherwise at the end of About)

```
AI tools: I used AI coding tools to build Why Red, and an AI agent that never saw the rules captured the hold-out logs. In the app, Claude Haiku 5.5 compares borderline groups and writes cause titles. It never decides whether a build is yours. Scoring the sample week took 18 AI calls and cost under $0.001.

My other entries: I entered four separate apps, and each one solves a different problem for different people. Why Red is for software teams and shows whether a failed build was caused by your change. On Notice is for support teams at health brands and finds side-effect reports in tickets. StillTrue is for sales and security teams and tells them when an answer they already sent a customer goes stale. Pass Muster is for defense suppliers and works out their NIST 800-171 score from Jira work. They share a small library I wrote for AI calls, job queues and sample data, and the features, data and screens are separate.

Limits: the sample is real failure logs from eight sample repos, replayed as one week. The logs came from three small demo repos built to fail, and the Docker Hub 429 is simulated and labeled. I chose the hold-out causes myself, but the rules were frozen before any of those logs existed. On that week it found 4 of 5 causes (precision 1.00, recall 0.93) and made 3 issues and 2 banners from 76 failed builds. Other tools also group build failures. Builds from Bitbucket can't use the "main before your pull request" proof yet, and the Teamwork Graph API is still a preview.
```
