# Why Red: judge guide

A five-minute walk through Why Red on your own Jira site. You need to be a Jira admin to load the sample data.

## 1. Install
1. Open the install link in the README ("For judges") and pick your site.
2. Approve the permissions. Why Red reads and writes Jira work, creates and deletes one sample project, and reports stored account ids to Atlassian once a week (the [privacy policy](privacy.md) says why).

## 2. Load the sample data
1. In Jira, open **Apps → Why Red**.
2. Press **Load sample week**. It takes a few minutes. The box shows each step while it runs, and you can leave the page and come back: the progress picks up where it was.
3. The sample is real failure logs from eight sample repos, replayed as one week. Why Red makes a project called SHOP for it.

## 3. Read the page
- **The count line** at the top shows how many red builds came in and how few real causes they make.
- **Each card is one cause:** its plain name, how many failures, repos and days it covers, and the Jira issue Why Red filed for it (SHOP-11 and up). One cause is an outside outage; it gets a banner, not an issue.
- **Open a card's issue.** The Bug lists the failures, and later failures arrive as comments, never as new issues.
- **Proof** (right side) shows the score on the sample week: how many real causes it found and how many it grouped wrongly.

## 4. Try it yourself
- **Check a log:** paste any CI failure log into the box on the right. Why Red shows the error line it picked and the cause it matches, without writing anything to Jira.
- **Send one more failure** (Setup → Sample data) sends one new red build. Within a few minutes it shows as a comment on its sample issue, not a new issue.
- **Load hold-out week** scores the rules on a second set of real failure logs, with causes the rules had never seen.

## 5. Clean up
**Setup → Sample data → Remove sample data** deletes the SHOP project, its issues and comments, and the sample rows. Builds your own CI sent stay.

## 6. Your own CI (optional)
**Setup → Add to your CI** shows one `curl` step for GitHub Actions or Bitbucket Pipelines, with your site's address and secret. Only an admin sees the secret.

## Not in this build yet
The work item sidebar verdict ("Not your change", with proof) and the Rovo Search connection are still being built. This guide gains their steps when they ship.
