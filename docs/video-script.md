# Why Red demo film: read-aloud script

**The basics:**
- **Length:** 17 short paragraphs, about 430 words (about 150 words a minute). Target 4:20 on screen, hard cap 4:30. Devpost allows under 5 minutes. Each paragraph is one scene. The film stretches each scene to fit your recording, so there is no clock to chase.
- **Voice:** the owner records one voice file for the film, using the same pipeline as the BuildHybridAI films (hackathon-kit `docs/patterns/submission-video.md`, `templates/video/`). There is no music. Captions are made from this script and match it word for word.
- **Footage:** recorded Dec 15–17 on the **video site**, which is seeded and pre-indexed on Dec 13 and left untouched afterwards. Light theme, a 1440×900 browser at 2x, and 125% zoom in Jira for legibility.

**Rules:**
- The verdict comes first, in the first 40 seconds.
- "Flaky" is never said or shown before 0:30. It never appears in the title card or the closing card.
- Every number on screen is real, read from the video site, and matches the proof strip.
- The one simulated cause (the Docker Hub 429) shows its "Simulated for the demo" note whenever it is on screen.

**Numbers below are targets.** Before recording, replace each one with the real value from the video site and `eval/results/*.json`: 214, 6, 5, 1, 41, 38, and the Week B scores. The paragraph text and the shot must say the same number.

## How to record

- Record all 17 paragraphs in one file, in order, with about 2 seconds of silence between paragraphs. That silence is where the file is split into `p1.mp3` ... `p17.mp3`. Voice Memos on a phone or a Mac is fine.
- If you stumble, stop and read the whole paragraph again. Then tell Claude which paragraph you redid: the splitter counts paragraphs, so a retake has to be cut by hand.
- Use a quiet room, with the phone a hand's width from your mouth.
- Speak as if you are explaining it to a friend across a table. Pause for a full beat at every period, because the animation is timed to those pauses.
- **Pronunciations:**
  - "Why Red" as two plain words.
  - "Rovo" as ROH-voh.
  - "tsc" as T-S-C.
  - "9:58" as "nine fifty-eight".
  - Other numbers as normal numbers.
- Keep the sentences as written. If you change the wording, keep the same number of sentences in the paragraph.
- When you are done, put the file in Downloads (macOS blocks reading the Voice Memos folder) and tell Claude.

## Script

The build reads the numbered lines below. Lines starting with `>` are delivery and shot notes; they are not read aloud.

**1.** Your build is red. Is it your change?
> Delivery (6 s): Slow and plain, like a question you have asked yourself many times.
> Shot: the title card "Why Red". Under it: "Your build is red. Is it your change?"

**2.** This is Priya's work item. Her pull request just failed. Before she opens a single log, Jira already says: not your change.
> Delivery (14 s): Calm. Put the weight on "already".
> Shot: Jira work item **SHOP-142** "Add coupon field". The cursor rests on the right sidebar, which shows **Build check: Not your change** in green. The section expands.

**3.** And it shows why. The same failure hit main at 9:58, before her pull request even existed. So it cannot be her code. The build machine changed, and it is already tracked in one issue.
> Delivery (12 s): Matter of fact. Pause after "existed".
> Shot: zoom on the evidence line, **"Also failed on main at 09:58 (run 4412), before your PR was opened."** Then the cause line, "Global tsc missing on the Ubuntu 26.04 runner · Build machine changed · SHOP-201", then the next step.

**4.** Why Red only clears you with proof. Here there is none, so it says: possibly yours, and points at the commit to look at first.
> Delivery (8 s): Even. Put no drama on "possibly yours".
> Shot: cut to **SHOP-150**. The sidebar reads **Possibly yours** in yellow: "First failed on your commit 9f3e1c2 at 11:40. Not seen anywhere your change can't be."

**5.** That is a rule, not a guess. AI never decides it.
> Delivery (7 s): Firm and short.
> Shot: hover "How we decide": "We say 'Not your change' only when the same failure also happened on a run that cannot include your change. AI never makes this call."

**6.** And every cause is in the Teamwork Graph.
> Delivery (5 s): Light, a teaser for the end of the film.
> Shot: **Rovo Search**, Atlassian's own search bar. Type "tsc"; the Why Red Document "Global tsc missing on the Ubuntu 26.04 runner" is the top result. Caption: **"Every cause is in the Teamwork Graph."** This is the same clip source as paragraph 16 (see the production notes).

**7.** Behind every verdict is the real cause. These are real failure logs from eight sample repos, replayed as one week: 214 red builds. Why Red finds six causes and files five Jira issues. Filing one issue per failing test would give you forty-one.
> Delivery (28 s): The heart of the film. Let the numbers land one at a time while the tiles collapse.
> Shot: the app page ("Load sample week" was clicked off camera; the replay button is pressed). **The collapse:** 214 red tiles fly into 6 cause cards, while the strip ticks to "214 red builds → 6 causes → 5 Jira issues, 1 banner. A tool that files one issue per test would file 41."

**8.** Each cause says what kind of problem it is, and the evidence for it. Here, the runner image changed, and a tool went missing.
> Delivery (15 s): Explaining, unhurried.
> Shot: the cause card "Global tsc missing…" expanded, showing "38 failures · 5 repos · 2 days". Under "How these were grouped", the signatures with "joined by: same error". The kind chip "Build machine changed": "runner changed from ubuntu-24.04 to ubuntu-26.04".

**9.** When the thirty-ninth build fails the same way, nobody gets a new ticket. It becomes one comment on the issue you already have.
> Delivery (25 s): A small smile on "nobody gets a new ticket".
> Shot: "Send one more failure" in the rail. Cut to SHOP-201's comments: one new comment, "1 more failure from this cause since 10:30: run 4467 (shop-web, SHOP-160)". The issue count does not change.

**10.** Outside outages get a banner, not a ticket, unless they keep coming back for three separate days.
> Delivery (15 s): Even.
> Shot: the outage banner, "Outside service down: npm registry timeouts…". The Docker Hub card shows "Banner only" and "Simulated for the demo".

**11.** And real bugs are never hidden. When SHOP-150's change merged, main broke. That gets its own issue, naming the exact commit.
> Delivery (30 s): Serious. This answers "does it just excuse everyone?". Weight on "never hidden".
> Shot: SHOP-150's change merged. The cause card "billing: tax rounding test fails on main" (kind "Broke on main"): "Started on main at commit 9f3e1c2; main passed at … just before". Then its Bug, which names the commit.

**12.** And once main is fixed, anyone still on the old code is told exactly what to do.
> Delivery (15 s): Warm, helpful.
> Shot: SHOP-157's sidebar, "Not your change", with the next step "Fixed on main at commit c4d5e6f. Update your branch from main, then rerun."

**13.** Does it work on data it has never seen? We froze the rules, then captured a second set of real failure logs, with causes the rules had never seen. Here is that score, published as it came out. And not once did it wrongly say "not your change".
> Delivery (25 s): Honest and steady. Pause after the question. Weight on "published as it came out".
> Shot: the Proof strip: "Tuning week (A): Found 6 of 6 real causes, 0 wrong groupings. Hold-out week (B), never tuned on: Found n of 5 real causes, n wrong groupings. Wrong 'Not your change': 0. AI: 21 calls, $0.003." The small line under it: "We chose the hold-out causes; the rules were frozen before any of its logs existed." Open "How we measured": each week's precision and recall, the per-cause table and the frozen rules hash.

**14.** You can paste your own failed log and see what it finds.
> Delivery (8 s): Inviting.
> Shot: the paste box. Paste a Week B log (a port collision). The result: the cleaned error line, "Port already in use", the signature, and "New cause".

**15.** AI only names causes and merges near-duplicates. Turn it off, and everything still works.
> Delivery (12 s): Reassuring. Weight on "still works".
> Shot: flip "AI titles and merging" to "Rules only". The page still works.

**16.** Every cause is written into Atlassian's Teamwork Graph, linked to its work items. So Rovo search and chat can find it, for anyone on your team.
> Delivery (25 s): Confident. This is the bonus category, so slow down on "Teamwork Graph".
> Shot: **Rovo Search**. Type "tsc"; the result is the Why Red Document "Global tsc missing on the Ubuntu 26.04 runner". Click it and land on SHOP-201. Then Rovo Chat: "What is breaking our builds this week?", and its answer citing the cause Documents. A small caption under the screen: "Why Red writes each cause into the Teamwork Graph".

**17.** Atlassian's own engineers lose more than a hundred and fifty thousand hours a year to reruns. Why Red tells you, in one line, whether it is your change.
> Delivery (12 s): Closing. Slow on the last six words, then stop. About 3 seconds of silence follow on the end card.
> Shot: the closing card: "Atlassian measured over 150,000 developer hours a year lost to reruns." Under it, small: "Source: Atlassian Engineering blog." Then: "Why Red: is it your change? Now you know." End card: "Works with GitHub Actions and Bitbucket Pipelines · One step in your CI".

## What every line is based on

| Line | Source |
|---|---|
| 2–5, 11, 12 | The video site's sidebar verdicts, from the sample scenarios S1–S9 (`demo/scenarios.ts`) |
| 7, 8 | The app page counts on the video site, and `eval/results/weekA.*.json` (per-test baseline) |
| 9 | "Send one more failure" on the video site, and the 30-minute comment rule (`engine/issueRules.ts`) |
| 10 | The banner rule (outside service, three separate days), design 4 |
| 13 | `eval/results/weekA.*.json` and the Week B result scored Dec 8 (`eval/results/history.json`) |
| 6, 16 | The live Rovo Search and Chat take on the video site, pre-indexed Dec 13 |
| 17 | [Atlassian Engineering, "Taming test flakiness"](https://www.atlassian.com/blog/atlassian-engineering/taming-test-flakiness-how-we-built-a-scalable-tool-to-detect-and-manage-flaky-tests). The title uses "flaky", but the card says "lost to reruns" and never uses that word, per the rules above. |

## Production notes
- **The Rovo fallback clip.** Indexing can be slow, and ECO-1679 is an open bug.
  - Record the Rovo Search shot on Dec 13, as soon as indexing finishes on the video site, and keep it as the fallback. The live take is used if it works on the day.
  - Paragraph 6 uses the first 5 seconds of the paragraph 16 take, so one recording serves both.
  - Either way, the clip is real, never a mock-up.
- **The SHOP-142 sidebar.** Spike SC2 chose option A: the lozenge shows on the collapsed panel with no expand (`spikes/RESULTS.md`). Load the work item once off camera so the first fetch is done.
- **People.** "Priya" is a made-up name used only in the voice-over. It is not in the product or the data (we never store authors).
- **Before recording,** check the light theme, check every number against the page, and confirm the text is readable at 1080p.
- **Upload:** YouTube, public, title "Why Red: is your red build your change? (Codegeist 2026)". The captions are uploaded as an `.srt` file built from this script.
