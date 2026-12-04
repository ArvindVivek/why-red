# Why Red privacy policy

Last updated: December 4, 2026

Why Red is a Forge app for Jira. When a CI build fails, it tells a developer whether the failure is their change, groups failures by their real cause, and files one Jira issue for each cause.

- **Vendor:** Arvind Vivekanandan.
- **Contact:** arvind.vivekk@gmail.com.

## The short version
- Everything Why Red stores stays in Atlassian's own Forge storage for your site. The app has no servers or databases of its own.
- The only data that leaves Atlassian is a short, cleaned piece of a build error, sent to Anthropic's Claude AI to name or group a cause. An admin can turn AI off in Setup ("Rules only"), and then nothing leaves Atlassian.
- Uninstalling the app deletes everything it stored.

## What the app stores
All of this lives in Forge SQL and Forge key-value storage, which Atlassian hosts for your site.

- **Build results your CI sends.** Each one holds:
  - the repo, branch, commit and job name;
  - the CI run link, the build machine image and the start time;
  - for a failure, at most 4 KB of the error text.
  - Passwords, tokens, keys and other secrets are blanked out before anything is stored.
  - Build results carry no author names or email addresses.
- **What it works out from those builds:** the causes, their Jira issue keys, the verdict for each work item, and a log of the comments it wrote.
- **Settings:** the Jira project and issue type to use, whether AI is on, and the secret your CI uses to send builds. The secret is kept in Forge's encrypted secret storage.
- **Background job records:** progress for jobs such as loading the sample data. Each one stores the Atlassian account id of the person who started it, so only that person (or a site admin) can see its progress. A "Load sample week" job also stores that account id as the sample project's lead.
- **Closed accounts:** Why Red reports the account ids it stores to Atlassian once a week, as Atlassian requires. When Atlassian says an account was closed, Why Red blanks that id everywhere it stored it.
- **AI usage records:** the date, model, token counts, cost and a one-way fingerprint of each AI request. The text of the request is not stored.
- **The sample data you load:** a sample project's work items and issues, recorded so that "Remove sample data" can delete them again.

Build results, causes and verdicts from your own CI are deleted after 30 days.

## What the app writes in your Jira site
- **Jira issues and comments:** Why Red files one Bug or Task for each real cause, and adds comments, in the project you choose. These belong to your site, like any other issue, and they stay after an uninstall.
- **Teamwork Graph:** once an org admin connects the app, it writes a short summary of each cause to the Teamwork Graph, so Rovo Search and Rovo Chat can find it. A summary holds:
  - the cause's title, kind and error line;
  - counts, repo names and Jira keys.
  - It holds no log excerpts and no people.
  - Everyone on the site can find these summaries.
  - Removing the connection in Atlassian Administration deletes them.

## What leaves Atlassian
Only AI requests, and only while AI is on. They go to Anthropic (`api.anthropic.com`), the one outside address the app is allowed to reach. A request is sent when:
- the app needs to decide whether two similar failures share a cause, or to write a cause's title;
- someone pastes a log into "Check a log".

Each request holds only:
- the cleaned error line;
- up to 3 stack frames;
- at most two error excerpts of 2 KB or less each, with secrets removed.

A request never includes Jira content, names, email addresses or account ids. Anthropic handles API data under its commercial terms and privacy policy (https://www.anthropic.com/legal/privacy).

With "Rules only" set in Setup, the app sends nothing outside Atlassian.

## Who can see what
- Anyone who can open a work item sees Why Red's verdict on it.
- Links to Jira issues are shown only to people who can open those issues.
- Only Jira admins can change settings or see the CI secret.

## Deleting your data
- **"Remove sample data"** deletes the sample project, its issues and comments, and the sample builds.
- **Uninstalling Why Red** deletes everything the app stored in Forge storage.
  - Jira issues and comments it filed stay in your project; delete them in Jira if you want them gone.
  - To remove the Teamwork Graph summaries as well, remove the app's connection in Atlassian Administration before you uninstall.

## Changes
If this policy changes, the new version is published at this address with a new date.

## Contact
Questions or requests: arvind.vivekk@gmail.com.
