# Why Red: judge guide

A walk through Why Red on your own Jira site. It takes about 10 minutes of your time plus about 15 minutes of waiting while the sample loads. You need to be a Jira admin to load the sample data. Steps 1 to 5 work on any Jira Cloud site. Step 6 needs Rovo (Atlassian's AI search and chat) on your site; without Rovo, everything else still works. Rovo may not be on a regular Atlassian Cloud trial; for step 6, use the free Rovo-enabled Codegeist development site: run `forge site provision` (setup steps at codegeist2026.devpost.com/resources).

## 1. Install
1. Open the install link from the Devpost submission and press **Get app**.
2. Choose your site and press **Install**.
3. The permissions screen lists Jira, Teamwork Graph (Atlassian's map of how work connects), app storage and personal data reporting, and says the app shares data with one domain outside Atlassian (the AI service, used only for cause titles and borderline groups; the [privacy policy](privacy.md) says what is sent). Approve it.

## 2. Load the sample data
1. In Jira, open **Apps → Why Red** (in the left sidebar under **Apps**). The page says "No builds yet".
2. Press **Load sample week**. It takes about 15 minutes. A strip at the top of the page shows each step ("Reading sample builds … of 243", in 12 steps). You can leave the page and come back; the progress picks up where it was.
3. The sample is real failure logs from eight sample repos, replayed as one week. Why Red makes a project called **Shop (sample)**, key SHOP, with 10 sample work items (SHOP-1 to SHOP-10).

## 3. Read the page
- **The count line** at the top: **135 red builds → 6 causes → 5 Jira issues + 1 banner**, and "one issue per failing test would file 39".
- **Each card is one cause:** its plain name, how many failures, repos and days it covers, and the Jira issue Why Red filed for it (SHOP-11 and up). For example, "Build machine changed" (`tsc` missing from the build image) covers 41 failures in 3 repos over 3 days, filed as SHOP-12.
- **One cause is an outside outage** (Docker Hub rate limit). It gets a banner, not an issue, and is labeled Simulated: it is the only failure produced by a local stub.
- **Open a card's issue.** The Bug lists the failures; later failures arrive as comments, never as new issues.
- **Proof** (right side) shows the score on the sample week: 6 of 6 real causes found, 0 wrong groupings, 0 wrong "Not your change" calls.

## 4. The verdict on a work item
1. Open **SHOP-1** ("Coupon field"). In the right column, below Details, Development and Automation, the **Why Red** panel shows **Not your change**. (A new site may also show a Quickstart panel on the far right; close it with **Dismiss Quickstart** for more room.)
2. Expand the panel. It shows the proof: the same failure on a run that cannot contain this change, such as a run on main before the branch existed, plus the cause and its Jira issue.
3. Open **SHOP-5** ("Tax rounding"). The panel shows **Possibly yours**: no run outside this change failed the same way, so Why Red does not clear it. AI never makes this call.

## 5. Try it yourself
- **Check a log:** paste any CI failure log into the box on the right of the Why Red page. Why Red shows the error line it picked and the cause it matches, without writing anything to Jira.
- **Send one more failure** (Setup → Sample data) sends one new red build. Within a few minutes it shows as a comment on its cause's issue, not a new issue.
- **Load hold-out week** (Setup → Sample data) scores the rules on a second set of real failure logs, with causes the rules had never seen. The result shows in Proof under "New week": 4 of 5 real causes found, 0 wrong groupings. It replaces the sample week's data and takes about 10 minutes.
- **Clean up:** Setup → Sample data → **Remove sample data**, then **Remove**, deletes the SHOP project, its issues and comments, and the sample rows. Builds your own CI sent stay.

## 6. Search with Rovo (Rovo sites only)
Why Red writes every cause into the Teamwork Graph. An org admin turns on the connection once:
1. Go to **Atlassian Administration → Connectors → Add connector**, choose your site, pick **Why Red causes**, and press **Connect**. Give it any nickname.
2. Causes are sent within the hour. Search Rovo for a cause, for example `tsc command not found`: the result shows the cause with its Jira key (SHOP-12).
3. Open **Rovo → Agents → All agents → Why Red** and ask "Why is the build red on SHOP-1?". The agent answers with the stored verdict and its proof.

**Without Rovo:** in step 1 your site shows as "Not available" and **Next** stays off, so the connection cannot be made. The Connect card on the Why Red page keeps saying "Connect to turn on search". Steps 1 to 5 are unaffected.

## 7. Your own CI (optional)
**Setup → Add to your CI** shows one `curl` step for GitHub Actions or Bitbucket Pipelines, with your site's address and secret. Only an admin sees the secret.
