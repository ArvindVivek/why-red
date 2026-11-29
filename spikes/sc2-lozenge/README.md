# Spike SC2: the sidebar lozenge

**Question (build-plan section 3).** Does an `issueContext` `dynamicProperties` lozenge appear on the collapsed
section before any expand? After one expand? Per issue? How fast does it update after the data changes? Is a
read-only Forge custom field (fallback B) visible in Details without a click?

**Pass condition (copied from section 3).** Record what shows, and when, for options A and B.

**If it fails.** Pick B; if B also needs a click, pick C. Update design 1.1 and video shot 1 the same day.

Design 1.1 has the options: **A** a per-issue lozenge on the collapsed "Build check" section, **B** a read-only
custom field "Build check" in Details, **C** a static label with the verdict one click away.

Only the lead runs these steps, and only after the owner unlock.

## What is in this folder
| File | What it does |
|---|---|
| `manifest.yml` | `jira:issueContext` with `dynamicProperties`, a read-only `jira:customField` (B), a web trigger |
| `src/index.ts` | `dynamicProperties` (logs every call and its lag since the last change), the panel resolver, the web trigger |
| `src/state.ts` | Per-issue state in KVS, the fetch log, the custom field write |
| `src/states.ts` | The four states and their lozenges (shared with the panel) |
| `src/frontend/index.tsx` | The expanded panel: current state, buttons to flip it, the fetch log |
| `shots/` | Screenshots you take go here |

Unsettled API details are marked `// VERIFY in SC2:` in the code.

The states: `not-yours` (green "Not your change"), `possibly` (yellow "Possibly yours"), `passing` (green
"Passing"), `none` (no lozenge, and an empty custom field).

## What you need before step 1
- The owner unlock. A Jira site (the SC1 site is fine; Rovo is not needed here). You are a site admin.
- A **second user**, not an admin, in a private browser window.
- One project of the type the seeder creates (ask the lead if unsure). If there is time, repeat step 10 on the
  other project type too (company-managed and team-managed place fields differently).
- Four work items **nobody has opened since the app was installed**: `<P>-1` to `<P>-4` below (for example
  SHOP-1 to SHOP-4). Make them right after step 2 and do not open them.
- A stopwatch and a notes file. Node 22 (`nvm use 22`).

## Run steps

### 1. Install and type-check (local, no unlock needed)
```
npm --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc2-lozenge" install --no-audit --no-fund
npx --prefix "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc2-lozenge" tsc --noEmit -p "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc2-lozenge/tsconfig.json"
```
Expect no output from `tsc` (0 errors).

### 2. Register, lint, deploy, install (owner unlock)
```
cd "/Users/arvind/Documents/Hackathons/Codegeist 2026/same-cause/spikes/sc2-lozenge"
forge settings set usage-analytics false     # once per Mac, if not done in SC1
forge register --name "Same Cause SC2"
forge lint
forge deploy -e development
forge install --site <site>.atlassian.net --product jira -e development
```
Record whether `forge lint` accepts the `jira:customField` block as written.

### 3. Get the web trigger URL
```
forge webtrigger -e development
```
Pick `sc2-flip`. In the same terminal, keep it in a shell variable for the steps below (do not paste it anywhere
public): `U='<the url>'`.

### 4. Set the data before anyone opens the work items
```
curl -s "$U?op=set&issue=<P>-1&state=not-yours"
curl -s "$U?op=set&issue=<P>-2&state=possibly"
curl -s "$U?op=set&issue=<P>-3&state=passing"
curl -s "$U?op=set&issue=<P>-4&state=none"
```
For each, record `state.field.method` and `state.field.status` (the custom field write for B). `appField` with
204 is the expected result. If it is `issueEdit` or `none`, copy `state.field.detail` into your notes.

### 5. Option A, before any expand (the most important check)
1. In the admin browser, open `<P>-1`. Do **not** click the "Build check" section.
2. Wait 10 seconds. Screenshot the right-hand context area: `shots/sc2-a-before-expand.png`.
3. Record: is the "Build check" section there? Does it show the green "Not your change" lozenge while collapsed?
4. In the terminal: `curl -s "$U?op=get&issue=<P>-1"`. Record `fetches.count`. A count of 0 means Jira did not
   call `dynamicProperties` before the expand, which matches the module page.

### 6. Option A, after one expand
1. Click "Build check" to expand it. The panel shows the state and the fetch log. Collapse it again.
2. Screenshot the collapsed section: `shots/sc2-a-after-expand.png`. Record whether the lozenge now shows.
3. Reload the page (Cmd+R). Wait 10 seconds without clicking. Screenshot: `shots/sc2-a-after-reload.png`.
   Record whether the lozenge shows on the collapsed section after the reload.
4. Record `fetches.count` again with the `op=get` call, and which actions made it go up.

### 7. Option A, per issue
Open `<P>-2`, `<P>-3` and `<P>-4` in turn, without expanding. For each, wait 10 seconds and record: does the
lozenge show before any expand on this issue (Jira may remember the expand per user, not per issue), and is it the
right one ("Possibly yours" yellow, "Passing" green, none)? Screenshots: `shots/sc2-a-per-issue-2.png`, `-3`, `-4`.

### 8. Option A, how fast it updates
On `<P>-2`, with the lozenge showing and the section collapsed:
1. `curl -s "$U?op=set&issue=<P>-2&state=passing"` and start the stopwatch.
2. Watch for 60 seconds without touching the page. Record whether the lozenge changes by itself, and when.
3. If not: expand and collapse the section once. Record whether it changed, and the stopwatch time.
4. If not: reload the page. Record whether it changed.
5. `curl -s "$U?op=get&issue=<P>-2"`: each `fetches.history` entry shows `msSinceChange`. Copy them into your notes.
6. Repeat with `state=none` and record whether the old lozenge disappears (the "no builds" state).

### 9. Option A, for a second user
In the private window, as the non-admin user, open `<P>-3` without expanding. Record whether the lozenge shows
before that user's first expand. Screenshot: `shots/sc2-a-second-user.png`.

### 10. Option B, the read-only custom field
1. Put "SC2 Build check" on the work item view, counting the clicks:
   - Team-managed project: Project settings, Issue types, pick the type, drag "SC2 Build check" into the fields.
   - Company-managed project: Settings (gear), Work items, Screens, the project's view screen, add the field.
   Record the path and the number of clicks (the seeder would have to do the same through the API).
2. Open `<P>-1`. Without clicking anything, is "SC2 Build check: Not your change" visible in Details, or is it
   under a "More fields" or "Show more" fold? Screenshot: `shots/sc2-b-details.png`.
3. Open `<P>-4` (empty value). Record whether the field is hidden when empty.
4. `curl -s "$U?op=set&issue=<P>-1&state=possibly"`. Record whether the field updates without a reload, and after
   a reload. Screenshot: `shots/sc2-b-updated.png`.
5. Check the second user sees the field too.

### 11. Logs
```
forge logs -e development --since 60m
```
Copy one `[sc2] dynamicProperties payload shape` line into your notes: it fixes the payload type for
`src/resolvers/verdictDynamic.ts`.

### 12. Decide
- **A** if the lozenge shows on the collapsed section, at least after the first expand (design 1.1).
- Otherwise **B** if the field is visible without a click.
- Otherwise **C**.
Update design 1.1 and video shot 1 the same day.

## What to write into `spikes/RESULTS.md`
```
## SC2  <YYYY-MM-DD>  <site>  result: PASS|FAIL
- measured: A before any expand <shows|no lozenge> (fetches.count <n>); after one expand <shows|not>; after reload
  <shows|not>; per issue: <P>-2 <…>, <P>-3 <…>, <P>-4 <…>; update after a data change: <by itself in n s | on
  collapse | on reload only>, msSinceChange <…>; none clears the lozenge <yes|no>; second user <…>;
  B: field write <appField 204|…>, on the view in <n> clicks, visible without a click <yes|no>, hidden when empty
  <yes|no>, updates <live|on reload>; payload key path <extension.issue.key|…>.
- decision: option <A|B|C> ships; design 1.1 and video shot 1 updated <yes>.
- screenshots: spikes/sc2-lozenge/shots/*.png
```
