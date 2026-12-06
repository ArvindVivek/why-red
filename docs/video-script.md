# Why Red demo film: read-aloud script

12 short paragraphs, about 430 words (about 150 words a minute), under 2:58 on screen at a natural pace.
Each paragraph is one scene, and the film stretches each scene to fit your recording, so there is no clock to chase.

**Voice:** the owner records one voice file for the whole film (hackathon-kit `templates/video/`). No system or synthetic voice, and no music. Captions are made from this script and match it word for word.

**Rules:**
- Open on the pain: a red build and the question of whose change broke it. The product never names or blames a person, and neither does the film.
- "Flaky" is never said. The kind is "fails at random".
- Every number is real and matches the screen. The numbers below were read from a fresh install on cg26-clean on 2026-12-05 (production 2.5.0) and match one-atlas-jjei: 135 red builds, 6 causes, 5 Jira issues + 1 banner, 39 for one issue per test, and 41 failures · 3 repos · 3 days for the tsc cause (SHOP-12).
- Sample data is "real failure logs from eight sample repos, replayed as one week". Never "real builds".
- The Docker Hub cause shows its "Simulated" note whenever it is on screen.
- Footage is captured after the recording (Dec 15 to 17): Jira scenes on one-atlas-jjei (Rovo on), the Rovo scenes there too. Close the Quickstart panel before work item shots. Rovo shots must not show other apps' chats.

## How to record

- Record all 12 paragraphs in one file, in order, with about 2 seconds of silence between paragraphs. That silence is where the file is split into `p1.mp3` ... `p12.mp3`. Voice Memos on a phone or a Mac is fine.
- If you stumble, stop and read the whole paragraph again. Then tell Claude which paragraph you redid: the splitter counts paragraphs, so a retake has to be cut by hand.
- Use a quiet room, with the phone a hand's width from your mouth.
- Speak as if you are explaining it to a friend across a table. Pause for a full beat at every period, because the animation is timed to those pauses.
- **Pronunciations:**
  - "Why Red" as two plain words.
  - "Rovo" as ROH-voh.
  - "nine fifty-eight" is written out; say it as written.
  - Other numbers as normal numbers.
- Keep the sentences as written. If you change the wording, keep the same number of sentences in the paragraph.
- When you are done, put the file in Downloads (macOS blocks reading the Voice Memos folder) and tell Claude.

## Script

The build reads the numbered lines below. Lines starting with `>` are delivery and shot notes; they are not read aloud.

**1.** It is ten in the morning, and your build is red. Was it your change, or did something else break? Most teams find out the slow way: rerun, wait, and ask around in chat.
> Delivery (13 s): Tired and familiar, like a question you have asked yourself many times.
> Shot: a GitHub Actions run page, red, "Process completed with exit code 127". The cursor hovers "Re-run jobs". Title card fades in over it: "Your build is red. Is it your change?"

**2.** Atlassian's own engineers measured more than a hundred and fifty thousand hours a year lost to reruns. Why Red answers the question before you open a single log.
> Delivery (11 s): Plain. Weight on "before you open a single log".
> Shot: a card, "Atlassian measured over 150,000 developer hours a year lost to reruns." Small under it: "Source: Atlassian Engineering blog." Cut to the Why Red title card.

**3.** This work item's pull request just failed. Jira already says: not your change. The same failure hit main at nine fifty-eight, before this pull request existed. The build machine changed, and it is already tracked in one issue.
> Delivery (17 s): Calm. Pause after "existed".
> Shot: SHOP-1 "Coupon field". The Why Red panel in the right column (below Details, Development and Automation) shows "Not your change". Expand it and zoom on the evidence line ("Also failed on main at 09:58 … before your PR was opened"), then the cause line "Build machine changed · SHOP-12".

**4.** When there is no proof, it says possibly yours, and points at the commit to look at first. That is a rule, not a guess. AI never decides it.
> Delivery (11 s): Firm. No drama on "possibly yours".
> Shot: SHOP-5 "Tax rounding", whose panel reads "Possibly yours" with its first commit. Open "How we decide" ("AI never makes this call").

**5.** Behind every answer is the real cause. These are real failure logs from eight sample repos, replayed as one week: a hundred and thirty-five red builds. Why Red finds six causes and files five Jira issues. A tool that filed one issue per failing test would have filed thirty-nine.
> Delivery (22 s): The heart of the film. Let each number land.
> Shot: the Why Red page, top. The count line "135 red builds → 6 causes → 5 Jira issues + 1 banner", then "A tool that files one issue per test would file 39."

**6.** Each cause says what kind of problem it is, with the evidence. Here, the build machine changed and the TypeScript compiler went missing: forty-one failures, across three repos, in three days. Every one of those builds was told the same thing: not your change, and here is the one issue that tracks it.
> Delivery (20 s): Explaining, unhurried.
> Shot: the first card, kind "Build machine changed", "Build fails: TypeScript compiler (tsc) not found in build script", the line "runner changed from ubuntu-24.04 to ubuntu-26.04", "41 failures · 3 repos · 3 days", Jira issue SHOP-12. Open "How these were grouped".

**7.** When the same failure comes back, nobody gets a new ticket. Thirty-eight more failures from this cause became one comment on the issue you already have.
> Delivery (11 s): A small smile on "nobody gets a new ticket".
> Shot: SHOP-12 in Jira: the Bug, then its comment "38 more failures from this cause since …". Back on the Why Red page the issue count stays at 5. Read the comment's count on screen before recording; if it differs, change the number in this paragraph.

**8.** An outside service going down gets a banner, not a ticket. But real bugs are never hidden. When a change broke main, that got its own issue.
> Delivery (12 s): Even, then serious on "never hidden".
> Shot: the banner and the Docker Hub card, "Banner only" with its "Simulated" note. Then the tax rounding card, kind "Broke on main", and its Jira issue (read the key on screen).

**9.** Every cause is written into Atlassian's Teamwork Graph, linked to its work items. So anyone on your team can find it in Rovo search, without ever opening Why Red. Ask the Why Red agent in Rovo what is breaking the build, and the answer is already there.
> Delivery (18 s): Confident. Slow down on "Teamwork Graph".
> Shot 1: Rovo Search on one-atlas-jjei. Type "tsc command not found"; the Why Red cause is a top result with its key SHOP-12. Click it.
> Shot 2: open the agent from **Rovo → Agents → All agents → Why Red** (not the work item's Agents picker, whose search does not list it). Use the starter "What is breaking our builds this week?" or ask "Why is the build red on SHOP-1?", and show the answer with its proof.

**10.** You can paste any failed log and see what it finds. AI only names causes and merges near duplicates. Turn it off, and everything still works.
> Delivery (11 s): Reassuring. Weight on "still works".
> Shot: "Check a log" on the right. Paste `sh: 1: tsc: command not found`; it matches the existing cause (SHOP-12). Then Setup, "AI titles and merging", switched to rules only.

**11.** Does it group failures correctly? On the sample week it found six of six real causes, with zero wrong groupings, and it never once wrongly said not your change. Then the rules were frozen and scored on a second set of real failure logs, with causes the rules had never seen. It found four of the five, still with zero wrong groupings.
> Delivery (23 s): Honest and steady. Pause after the question. Say "four of the five" plainly; it is the honest number.
> Shot: the Proof card, "Found 6 of 6 real causes, 0 wrong groupings." and "Wrong 'Not your change': 0." Then "New week (rules never saw it): Found 4 of 5 real causes, 0 wrong groupings."

**12.** Your build is red. Why Red tells you, in one line, whether it is your change.
> Delivery (8 s): Closing. Slow on the last six words, then stop. About 3 seconds of silence on the end card.
> Shot: the end card, "Why Red: is it your change? Now you know." Under it: "Works with GitHub Actions and Bitbucket Pipelines · One step in your CI".

## What every line is based on

| Line | Source |
|---|---|
| 2 | [Atlassian Engineering, "Taming test flakiness"](https://www.atlassian.com/blog/atlassian-engineering/taming-test-flakiness-how-we-built-a-scalable-tool-to-detect-and-manage-flaky-tests). The card says "lost to reruns" and never uses the title's word. |
| 3, 4 | The sidebar verdicts from the sample scenarios (`demo/scenarios.ts`), seen live on SHOP-1 and SHOP-5 on cg26-clean |
| 5 | The live Why Red page on cg26-clean and one-atlas-jjei, and `eval/results/weekA.rules.json` (the one-issue-per-test baseline, 39) |
| 6 | The live tsc card: 41 failures, 3 repos, 3 days, SHOP-12 |
| 7 | The live SHOP-12 comment and the 30-minute comment rule (`src/engine/issueRules.ts`) |
| 8 | The banner rule (outside service, three separate days), design 4; the live Docker Hub and tax rounding cards |
| 9 | Design 6 (cause Documents in the Teamwork Graph), `spikes/RESULTS.md` SC1 (indexed in about 2 minutes), the live Rovo search hit for SHOP-12, and the `why-red-agent` Rovo agent in `manifest.yml` |
| 10 | The live "Check a log" box and the "AI titles and merging" setting |
| 11 | `eval/results/weekA.*.json` (6 of 6, 0 wrong groupings, wrong "Not yours" 0) and `eval/results/weekB.rules.json` (4 of 5, 0 wrong groupings, wrong "Not yours" 0; scored once with the frozen rules_hash a64a45dc91d7d976) |
