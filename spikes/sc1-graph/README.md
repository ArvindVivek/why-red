# Spike SC1: Teamwork Graph (kill gate G1)

**Question (build-plan section 3).** Does one `atlassian:document` written with `graph.setObjects` appear in
**Rovo Search** within 30 minutes on a fresh site after Connect? Which principal type works
(`ATLASSIAN_WORKSPACE` or `EVERYONE`)? Does `associations.set` take an object or an array? Does `resource:` work
for icons, or are https URLs needed? Which delete function exists? How long does the Connect step take, clicked as
a judge would?

**Pass condition (copied from section 3).** The Document is found by its title and by a word in its text, by the
admin **and** a second non-admin user, within 30 minutes. Clicking it opens the Jira work item it links to.

**If it fails.** Retry once on a second fresh site (ECO-1679 is flaky by report). Fails twice: **stop the entry**
(build-plan section 12).

Only the lead runs these steps, and only after the owner unlock. Every cloud command below needs it.

## What is in this folder
| File | What it does |
|---|---|
| `manifest.yml` | `graph:connector` (`atlassian:document`, `onConnectionChange`), a global page, a web trigger |
| `src/graphOps.ts` | The connection record, the Document write, index status, the three delete candidates, the 6.7 graph read |
| `src/switches.ts` | The open questions as switches: principal, associations shape, category, delete function, read query |
| `src/log.ts` | Logs every request and response as a shape and a cut value (no secrets) to `forge logs` and to the page |
| `src/frontend/index.tsx` | The spike page: switches, the Write / Check / Delete / Graph read buttons, the log |
| `resources/icons/` | The two icons for the `resource:` icon test (step 10) |
| `shots/` | Screenshots you take go here |

Every unsettled API detail is marked `// VERIFY in SC1:` in the code. Search for it before you start.

## What you need before step 1
- The owner unlock (build-plan section 11).
- A **fresh** Jira Cloud site with Rovo. Plain free dev sites often lack Rovo, so make it with `forge site provision`
  (repo CLAUDE.md, Known gotchas). Write its name down: it is `<site>` below, for example `sc-build-1`.
- You are an **org admin** on that site (installing an app with graph scopes needs one).
- A **second user** on the site who is a normal Jira user, **not** an admin, with access to the project below.
  Invite them in Atlassian Administration, accept the invite in a private browser window, keep that window open.
- A Jira project with one work item, for example `SHOP-1`. That key is `<KEY>` below.
- A stopwatch (the phone is fine) and a notes file for the times.
- Node 22 in the terminal (`nvm use 22`); the Forge CLI warns on Node 23.

## Run steps

### 1. Install and type-check (local, no unlock needed)
```
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc1-graph" install --no-audit --no-fund
npx --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc1-graph" tsc --noEmit -p "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc1-graph/tsconfig.json"
```
Expect no output from `tsc` (0 errors).

### 2. Register, lint, deploy, install (owner unlock)
The Forge CLI works on the folder it is run in, so open a terminal in this folder first:
```
cd "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc1-graph"
forge settings set usage-analytics false     # once per Mac; the first run otherwise stops on a consent prompt
forge login                                  # owner, once
forge register --name "Same Cause SC1"       # rewrites app.id in manifest.yml
forge lint
forge deploy -e development
forge install --site <site>.atlassian.net --product jira -e development
```
- Record: did `forge lint` pass with no errors? If it flags a key, copy the exact message into your notes.
- When `forge install` lists the scopes, take a screenshot: `shots/sc1-install-scopes.png`.

### 3. Get the web trigger URL (optional, for terminal retries)
```
forge webtrigger -e development
```
Pick `sc1-trigger`. Keep the URL private (anyone with it can write a spike Document). Examples:
`curl -s "<url>?op=status"`, `curl -s "<url>?op=write&issue=<KEY>&docId=sc1-doc-9&principal=EVERYONE"`.

### 4. The Connect click, timed as a judge would do it
A judge reads one sentence and clicks. Do the same, and do not hurry or skip ahead.
1. In the admin browser, open `https://admin.atlassian.com`. **Start the stopwatch** when the page has loaded.
2. Click **Apps**, then **Site** (pick `<site>` if asked), then **Connected apps**, then **Same Cause SC1**, then
   the **Connections** tab, then **Connect**. Type the nickname `SC1` and confirm.
3. **Stop the stopwatch** when the page shows the connection as connected. Note the wall-clock time `T_connect`.
4. Screenshot every screen on the way: `shots/sc1-connect-1.png`, `shots/sc1-connect-2.png`, … The last one must
   show the connected state. These go into the judge guide (design 6.6).
5. Record: seconds on the stopwatch, the number of clicks, and anything a judge could get stuck on (a missing
   menu item, a wrong label, a permission screen).
6. In Jira, open **Apps → SC1 graph spike** and press **Refresh**. The green box shows when `onConnectionChange`
   arrived. Record `delay = receivedAt − T_connect` in seconds (receivedAt is UTC).
7. Also check `forge logs -e development --since 15m`: the `onConnectionChange request` line shows the real payload
   shape. Copy that line into your notes (it decides `src/graph/connector.ts`).

### 5. Write one Document (time zero for the 30 minutes)
On the spike page:
1. Switches: Principal `ATLASSIAN_WORKSPACE`, associations `array`, category `DOCUMENT`.
2. Work item key `<KEY>`. Unique word: a made-up word nobody else uses, for example `quokkaplum7`. Leave the
   Document id as `sc1-doc-1`.
3. Click **Write Document**. Note the time `T0` (the `writtenAt` on the page).
4. Read **Last result**:
   - `out.ok: true` and `response.results.accepted` has one entry: go on.
   - `rejected` with errors: copy the errors. If they name `associations`, switch associations to `object` and
     click Write again. If they name the category, switch category to `document` and write again. If they name the
     principal, switch to `EVERYONE`. Each try bumps `updateSequenceNumber`, so re-writing is safe.
   - Record which combination was accepted.
5. Screenshot the page: `shots/sc1-write-accepted.png`.

### 6. Watch the index (ECO-1679 check)
Click **Check index status** at T0 + 1, 5, 10, 20 and 30 minutes. Record `indexStatus.status` each time
(`INDEXED`, `NOT_INDEXED`, `UNKNOWN`). If it stays `NOT_INDEXED` at 30 minutes while setObjects accepted the object,
that is ECO-1679. Screenshot the first `INDEXED`: `shots/sc1-indexed.png`.

### 7. Rovo Search as the admin
Every 5 minutes from T0, until found or until T0 + 30 minutes:
1. In Jira, click the search box at the top and search the exact title `SC1 spike document quokkaplum7` (or the
   title the page shows). Open the full Rovo Search results page if the quick list does not show it.
2. Search the unique word alone: `quokkaplum7`.
3. Record the minute (after T0) each search first finds the Document. Screenshots:
   `shots/sc1-search-title-admin.png`, `shots/sc1-search-word-admin.png`.
4. Click the result. It must open `<site>.atlassian.net/browse/<KEY>`. Screenshot: `shots/sc1-click-opens-issue.png`.

### 8. Rovo Search as the non-admin user
In the private window (second user), do the same two searches at the same 5-minute marks. Record the minute each
is found. Screenshots: `shots/sc1-search-title-user.png`, `shots/sc1-search-word-user.png`.
- **Found by both users by T0 + 30 minutes:** SC1 passes on the principal you used.
- **Admin finds it, the user does not by T0 + 30:** switch Principal to `EVERYONE`, set Document id `sc1-doc-2`
  and a new unique word, click Write Document, and repeat steps 6 to 8 with a new T0. Record which principal worked.
- **Neither finds it by T0 + 30:** SC1 fails on this site. Go to step 13.

### 9. Delete functions (after steps 7 and 8 are recorded)
For each candidate, write a fresh Document, delete it, and check:
1. Document id `sc1-doc-del1`, new word, Write. Switch Delete to `byExternalId`, click **Delete**. Record the
   response (`success`, any `error`) and the `after.object` result (it should no longer return the object).
2. Document id `sc1-doc-del2`, new word, Write. Switch Delete to `upsertRemoved`, click **Delete**. The Document
   is rewritten with "(removed)" in its title. This is the fallback in design 6.4.
3. Last, because it removes **every** spike Document (they all carry the property `spike: sc1`): switch Delete to
   `byProperties`, click **Delete**, record the response.
4. 10 minutes later, search the words of the deleted Documents in Rovo Search. Record whether they are gone.
Record which delete function works. Screenshot: `shots/sc1-delete.png`.

### 10. Icons: https URL against `resource:`
1. Screenshot the connector row on the Connected apps page with the https icons: `shots/sc1-icons-https.png`.
2. In `manifest.yml`, comment out the two https icon lines, uncomment the two `resource:icons;…` lines, and
   uncomment the `icons` resource at the bottom of `resources`.
3. Run `forge lint`, then `forge deploy -e development`. Record whether lint or deploy rejects it, with the message.
4. If it deployed, reload the Connected apps page. Screenshot: `shots/sc1-icons-resource.png`. Record whether the
   icon shows. Put the https lines back afterwards if `resource:` fails.

### 11. Design 6.7 graph read (one hour, time-boxed; stop at 60 minutes whatever the state)
Needs a work item with a linked pull request (GitHub for Jira or Bitbucket connected to the site, and a PR whose
branch or title contains the key). Call it `<PRKEY>`.
1. Start a 60-minute timer.
2. In `manifest.yml`, uncomment `read:graph:issue:jira` and `read:graph:pull-request:external`. Then:
   ```
   forge lint
   forge deploy -e development
   forge install --upgrade --site <site>.atlassian.net --product jira -e development
   ```
   Record whether lint accepts the two scope names (they are NOT CHECKED).
3. On the spike page, set the work item key to `<PRKEY>`. For each Graph read query mode, click **Run graph read**:
   - `teamworkGraph` (the community field `jiraWorkItemLinkedExternalPullRequests`),
   - `aggGraphStore` (the older `issueAssociatedPr` relation; ids and type names only),
   - `custom`: paste a query from the Teamwork Graph API docs if the first two fail.
4. For each mode record: `status` (HTTP), `summary.outcome` (`data`, `empty list`, `errors`, `no data`),
   `summary.edgeCount`, `summary.createdTimes`, `summary.branches`, `ms` and `overProductionBudget` (over 2 s).
   An empty list with HTTP 200 most likely means a missing scope (design 6.7). Screenshot the best result:
   `shots/sc1-graph-read.png`.
5. Also run it as the non-admin user (the page is open to every user). Record the outcome.
6. **Result for the lead's Dec 3 decision:** "returns a PR with its created time" or "does not".

### 12. Disconnect and reconnect (lifecycle, 5 minutes)
In Connected apps, disconnect `SC1`. Refresh the spike page: the connection is gone and the log shows a
`DELETED` call. Connect again and record whether `CREATED` arrives. Record the times in your notes.

### 13. If SC1 failed
Retry once on a second fresh site: make it with `forge site provision`, then repeat steps 2 and 4 to 8 there
(`forge install --site <second-site>.atlassian.net --product jira -e development`). If it fails again, SC1 has
failed twice: **stop the entry** (build-plan section 12) and tell the lead the same day.

## What to write into `spikes/RESULTS.md`
Replace the SC1 block with this, filled in:
```
## SC1  <YYYY-MM-DD>  <site>  result: PASS|FAIL
- measured: Connect <n> s and <k> clicks (stuck points: …); onConnectionChange <n> s after the click, payload keys …;
  setObjects accepted with principal <…>, associations <array|object>, category <DOCUMENT|document>;
  index status INDEXED at T0+<n> min; Rovo Search found by title at <n> min and by word at <n> min (admin),
  <n> and <n> min (non-admin); the click opened <KEY>; delete: byExternalId <works|fails>, byProperties <…>,
  upsertRemoved <…>; icons: https <ok|rejected>, resource: <ok|rejected>; graph read: teamworkGraph <outcome>,
  aggGraphStore <outcome>, custom <outcome>, created time <found|not found>; second site: <not needed|PASS|FAIL>.
- decision: principal <…> and associations <…> go into src/graph/documents.ts; delete uses <…>; icons use <…>;
  graph read <ships|does not ship> (lead, Dec 3); entry <continues|stops>.
- screenshots: spikes/sc1-graph/shots/*.png
```
Then update design 6.1 and the repo CLAUDE.md Known gotchas with anything that differed from the docs.
