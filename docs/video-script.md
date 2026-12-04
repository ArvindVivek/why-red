# Why Red demo film: read-aloud script

12 short paragraphs, about 420 words (about 150 words a minute), under 2:58 on screen at a natural pace.
Each paragraph is one scene, and the film stretches each scene to fit your recording, so there is no clock to chase.

**Voice:** the owner records one voice file for the whole film (hackathon-kit `templates/video/`). No system or synthetic voice, and no music. Captions are made from this script and match it word for word.

**Rules:**
- Open on the pain: a red build and the question of whose change broke it. The product never names or blames a person, and neither does the film.
- "Flaky" is never said. The kind is "fails at random".
- Every number is real and matches the screen. The numbers below were read from one-atlas-jjei on 2026-12-04 (version 3.4.0); check them again on the video site before recording.
- Sample data is "real failure logs from eight sample repos, replayed as one week". Never "real builds".
- The Docker Hub cause shows its "Simulated" note whenever it is on screen.

**Shots that need unbuilt work** (marked **[needs WP-F5]** or **[needs WP-F3]** below):
- WP-F5, the work item sidebar: paragraphs 3 and 4.
- WP-F3, the Why Red connector: paragraph 9. Today's Rovo footage is the SC1 spike document "SC1 spike document quillmarrow" (`docs/screens/live/11-rovo-search-hit.png`), which is a fallback only. The final shot must be a Why Red cause.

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
> Shot **[needs WP-F5]**: a SHOP work item. The right sidebar shows "Not your change". Zoom on the evidence line, "Also failed on main at 09:58 … before your PR was opened", then the cause line "Build machine changed · SHOP-12".

**4.** When there is no proof, it says possibly yours, and points at the commit to look at first. That is a rule, not a guess. AI never decides it.
> Delivery (11 s): Firm. No drama on "possibly yours".
> Shot **[needs WP-F5]**: another work item whose sidebar reads "Possibly yours" with its first commit. Hover "How we decide".

**5.** Behind every answer is the real cause. These are real failure logs from eight sample repos, replayed as one week: a hundred and thirty-five red builds. Why Red finds six causes and files five Jira issues. A tool that filed one issue per failing test would have filed thirty-nine.
> Delivery (22 s): The heart of the film. Let each number land.
> Shot: the app page (`docs/screens/live/03-app-loaded-top.png`). The funnel: "135 red builds → 6 causes → 5 Jira issues, 1 banner", and "A tool that files one issue per test would file 39."

**6.** Each cause says what kind of problem it is, with the evidence. Here, the build machine changed and the TypeScript compiler went missing: forty-one failures, across three repos, in three days. Every one of those builds was told the same thing: not your change, and here is the one issue that tracks it.
> Delivery (20 s): Explaining, unhurried.
> Shot: the cause card "tsc command not found", kind "Build machine changed", "41 failures · 3 repos · 3 days", linked to SHOP-12.

**7.** When the same failure comes back, nobody gets a new ticket. Thirty-eight more failures from this cause became one comment on the issue you already have.
> Delivery (11 s): A small smile on "nobody gets a new ticket".
> Shot: SHOP-12 in Jira (`docs/screens/live/10-jira-bug-SHOP-12-comment.png`): the Bug, then its comment "38 more failures from this cause since Dec 4, 10:51 UTC …". The issue count on the app page stays at 5.

**8.** An outside service going down gets a banner, not a ticket. But real bugs are never hidden. When a change broke main, that got its own issue.
> Delivery (12 s): Even, then serious on "never hidden".
> Shot: the banner and the Docker Hub card, "Banner only" with its "Simulated" note. Then the "tax rounding" card, kind "Broke on main", and its issue SHOP-14.

**9.** Every cause is written into Atlassian's Teamwork Graph, linked to its work items. So anyone on your team can find it in Rovo search, without ever opening Why Red. Ask what is breaking the build, and the answer is already there.
> Delivery (17 s): Confident. Slow down on "Teamwork Graph".
> Shot **[needs WP-F3]**: Rovo Search. Type "tsc"; the Why Red cause Document is the top result, linked to its work item. Click it. Fallback until WP-F3 ships: the live SC1 take (`docs/screens/live/11-rovo-search-hit.png`), a Document indexed by the same connector path and linked to WRS-1.

**10.** You can paste any failed log and see what it finds. AI only names causes and merges near duplicates. Turn it off, and everything still works.
> Delivery (11 s): Reassuring. Weight on "still works".
> Shot: "Check a log" in the rail. Paste the stored tsc line (the line `scripts/build.sh: line 6: tsc: command not found`, so it matches the existing cause; a different line gives "New cause"). Then Setup, "AI titles and merging", switched to rules only.

**11.** Does it group failures correctly? On the sample week it found six of six real causes, with zero wrong groupings, and it never once wrongly said not your change. Then we froze the rules and scored a second set of real failure logs, with causes the rules had never seen.
> Delivery (20 s): Honest and steady. Pause after the question.
> Shot: the Proof card, "Found 6 of 6 real causes, 0 wrong groupings." Then the hold-out week's line as it came out on Dec 8, whatever it says.

**12.** Your build is red. Why Red tells you, in one line, whether it is your change.
> Delivery (8 s): Closing. Slow on the last six words, then stop. About 3 seconds of silence on the end card.
> Shot: the end card, "Why Red: is it your change? Now you know." Under it: "Works with GitHub Actions and Bitbucket Pipelines · One step in your CI".

## What every line is based on

| Line | Source |
|---|---|
| 2 | [Atlassian Engineering, "Taming test flakiness"](https://www.atlassian.com/blog/atlassian-engineering/taming-test-flakiness-how-we-built-a-scalable-tool-to-detect-and-manage-flaky-tests). The card says "lost to reruns" and never uses the title's word. |
| 3, 4 | The sidebar verdicts from the sample scenarios (`demo/scenarios.ts`), shown once WP-F5 ships |
| 5 | The live app page on one-atlas-jjei (3.4.0) and `eval/results/weekA.rules.json` (the one-issue-per-test baseline, 39) |
| 6 | The live "tsc command not found" card: 41 failures, 3 repos, 3 days |
| 7 | The live SHOP-12 comment and the 30-minute comment rule (`src/engine/issueRules.ts`) |
| 8 | The banner rule (outside service, three separate days), design 4; the live Docker Hub and tax rounding cards |
| 9 | Design 6 (cause Documents in the Teamwork Graph), and `spikes/RESULTS.md` SC1 (indexed in about 2 minutes) |
| 10 | The live "Check a log" box and the "AI titles and merging" setting |
| 11 | `eval/results/weekA.*.json` (6 of 6, 0 wrong groupings, wrong "Not yours" 0) and the hold-out result scored Dec 8 (`eval/results/history.json`) |
