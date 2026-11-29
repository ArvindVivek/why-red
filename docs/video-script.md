# Why Red: demo video script

**The basics:**
- **Length:** target 4:20, hard cap 4:30. Devpost allows under 5 minutes.
- **Voice:** captions plus a system voice, the portfolio default (planning repo section 8, item 10), unless the owner records it. No music.
- **Recording:** recorded Dec 15–17 on the **video site**, which is seeded and pre-indexed on Dec 13 and left untouched afterwards. Light theme, a 1440×900 browser at 2x, 125% zoom in Jira for legibility.

**Rules:**
- The verdict comes first, in the first 40 seconds.
- "Flaky" is never said or shown before 0:30. It never appears in the title card or the closing card.
- Every number on screen is real, read from the video site, and matches the proof strip.
- The one simulated cause (the Docker Hub 429) shows its "Simulated for the demo" note when it is on screen.

**Numbers below are targets.** Before recording, replace each one with the real value from the video site and `eval/results/*.json`: 214, 6, 5, 1, 41, 38, and the Week B scores.

---

| Time | Shot (what is on screen) | Voice-over (spoken; captions match) |
|---|---|---|
| **0:00–0:06** | Title card: "Why Red". Under it: "Your build is red. Is it your change?" | "Your build is red. Is it your change?" |
| **0:06–0:20** | Jira work item **SHOP-142** "Add coupon field". The cursor rests on the right sidebar: **Build check: Not your change** (green). The section expands | "This is Priya's work item. Her pull request just failed. Before she opens a single log, Jira already says: not your change." |
| **0:20–0:32** | Zoom on the evidence line: **"Also failed on main at 09:58 (run 4412), before your PR was opened."** Then the cause line: "Global tsc missing on the Ubuntu 26.04 runner · Build machine changed · SHOP-201." Then the next step | "And it shows why. The same failure hit main at 9:58, before her pull request even existed. So it cannot be her code. The build machine changed, and it is already tracked in one issue." |
| **0:32–0:40** | Cut to **SHOP-150**. The sidebar reads **Possibly yours** (yellow): "First failed on your commit 9f3e1c2 at 11:40. Not seen anywhere your change can't be." | "Why Red only clears you with proof. Here there is none, so it says: possibly yours, and points at the commit to look at first." |
| **0:40–0:47** | Hover "How we decide": "We say 'Not your change' only when the same failure also happened on a run that cannot include your change. AI never makes this call." | "That is a rule, not a guess. AI never decides it." |
| **0:47–0:52** | **Rovo Search** (Atlassian's own search bar): type "tsc"; the Why Red Document "Global tsc missing on the Ubuntu 26.04 runner" is the top result. Caption: **"Every cause is in the Teamwork Graph."** (Same clip source as 3:45; see production notes) | "And every cause is in the Teamwork Graph." |
| **0:52–1:20** | The app page. "Load sample week" was clicked off camera, and the replay button is pressed. **The collapse:** 214 red tiles fly into 6 cause cards while the strip ticks to "214 red builds → 6 causes → 5 Jira issues, 1 banner. A tool that files one issue per test would file 41." | "Behind every verdict is the real cause. These are real failure logs from eight sample repos, replayed as one week: 214 red builds. Why Red finds six causes and files five Jira issues. Filing one issue per failing test would give you forty-one." |
| **1:20–1:35** | Cause card "Global tsc missing…" expanded: "38 failures · 5 repos · 2 days". "How these were grouped": signatures with "joined by: same error". Kind chip "Build machine changed": "runner changed from ubuntu-24.04 to ubuntu-26.04" | "Each cause says what kind of problem it is, and the evidence for it. Here, the runner image changed, and a tool went missing." |
| **1:35–2:00** | Rail: "Send one more failure". Cut to SHOP-201's comments: one new comment, "1 more failure from this cause since 10:30: run 4467 (shop-web, SHOP-160)". Issue count unchanged | "When the thirty-ninth build fails the same way, nobody gets a new ticket. It becomes one comment on the issue you already have." |
| **2:00–2:15** | The outage banner: "Outside service down: npm registry timeouts…". The Docker Hub card shows "Banner only" and "Simulated for the demo" | "Outside outages get a banner, not a ticket, unless they keep coming back for three separate days." |
| **2:15–2:45** | **The regression is not hidden.** SHOP-150's change merged. The cause card "billing: tax rounding test fails on main" (kind "Broke on main"): "Started on main at commit 9f3e1c2; main passed at … just before". Its Bug, which names the commit | "And real bugs are never hidden. When SHOP-150's change merged, main broke. That gets its own issue, naming the exact commit." |
| **2:45–3:00** | SHOP-157's sidebar: "Not your change", with the next step "Fixed on main at commit c4d5e6f. Update your branch from main, then rerun." | "And once main is fixed, anyone still on the old code is told exactly what to do." |
| **3:00–3:25** | Proof strip: "Tuning week (A): Found 6 of 6 real causes, 0 wrong groupings. Hold-out week (B), never tuned on: Found n of 5 real causes, n wrong groupings. Wrong 'Not your change': 0. AI: 21 calls, $0.003." The small line under it: "We chose the hold-out causes; the rules were frozen before any of its logs existed." Open "How we measured": each week's precision and recall, the per-cause table and the frozen rules hash | "Does it work on data it has never seen? We froze the rules, then captured a second set of real failure logs, with causes the rules had never seen. Here is that score, published as it came out. And not once did it wrongly say 'not your change'." |
| **3:25–3:45** | Paste box: paste a Week B log (a port collision). The result: the cleaned error line, "Port already in use", the signature, "New cause". Then flip "AI titles and merging" to "Rules only", and the page still works | "You can paste your own failed log and see what it finds. AI only names causes and merges near-duplicates. Turn it off, and everything still works." |
| **3:45–4:10** | **Rovo Search** (Atlassian's own search bar): type "tsc". The result is the Why Red Document "Global tsc missing on the Ubuntu 26.04 runner"; click it and land on SHOP-201. Then Rovo Chat: "What is breaking our builds this week?" and its answer citing the cause Documents. Under the screen, a small caption: "Why Red writes each cause into the Teamwork Graph" | "Every cause is written into Atlassian's Teamwork Graph, linked to its work items. So Rovo search and chat can find it, for anyone on your team." |
| **4:10–4:22** | Closing card: "Atlassian measured over 150,000 developer hours a year lost to reruns." Under it, small: "Source: Atlassian Engineering blog." Then: "Why Red: is it your change? Now you know." | "Atlassian's own engineers lose more than a hundred and fifty thousand hours a year to reruns. Why Red tells you, in one line, whether it is your change." |
| **4:22–4:25** | End card: "Works with GitHub Actions and Bitbucket Pipelines · One step in your CI" | (silence) |

---

## Production notes
- **Rovo fallback clip.** Indexing can be slow; ECO-1679 is an open bug.
  - Record the Rovo Search shot on Dec 13, as soon as indexing finishes on the video site, and keep it as the fallback.
  - The live take is used if it works on the day.
  - The 0:47 shot is the first 5 seconds of the same Rovo Search take used at 3:45, so one recording serves both.
  - Either way, the clip is real: never a mock-up.
- **SHOP-142 sidebar.** Spike SC2 decides what the collapsed sidebar shows:
  - If the lozenge needs one expand (option A after the first expand), do that expand off camera before recording.
  - If option C ships, change 0:06–0:20 to show the click, with the line "One click on Build check says: not your change."
- **People.** "Priya" is a made-up name used only in the voice-over. It is not in the product or the data (we never store authors).
- **Source for 150,000 hours:** [Atlassian Engineering, "Taming test flakiness"](https://www.atlassian.com/blog/atlassian-engineering/taming-test-flakiness-how-we-built-a-scalable-tool-to-detect-and-manage-flaky-tests). The blog's title uses "flaky", but the card says "lost to reruns" and never uses that word, per the rules above.
- **Before recording,** check the light theme, check every number against the page, and confirm the text is readable at 1080p.
- **Upload:** YouTube, public, title "Why Red: is your red build your change? (Codegeist 2026)". Captions are uploaded as an `.srt` file.
