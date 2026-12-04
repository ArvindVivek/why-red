# Spike results

Run live on cg26-build.atlassian.net (development environment) on 2026-12-04 by the bring-up agent. Each spike's
README lists what to measure. Times are UTC.

## SC1  2026-12-04  site: cg26-build  result: BLOCKED (not failed): Rovo is not enabled on the build site
- **measured:**
  - The connector was connected through Atlassian Administration → Connected apps (shots `sc1-connect-*`).
  - One Document was written at 07:29:34Z: displayName "SC1 spike document quokkaplum7", associated with WRS-1, principal `ATLASSIAN_WORKSPACE`.
  - `getObjectByExternalId` returns it in full (ari, content, permissions), so the write path works.
  - `op=index` reported `NOT_INDEXED` at 07:39:48Z, 08:06:49Z and 08:30:38Z.
  - Rovo is not enabled on cg26-build. Without Rovo there is no Rovo Search to index into, so ECO-1679 (stuck at 0 objects) can be neither confirmed nor ruled out here.
- **not checked:**
  - Search by title and by word.
  - Clicking the result to open the work item.
  - The non-admin search check. No second user exists, and adding one is an owner action.
- **decision:**
  - The kill gate cannot be judged on this site.
  - Owner action: enable Rovo, either by starting the Teamwork Collection trial on cg26-build or by running `forge site provision` for a Rovo-enabled dev site.
  - Then re-run `?op=write` and poll `?op=index` for 30 to 60 minutes.
  - The principal question (`ATLASSIAN_WORKSPACE` or `EVERYONE`) stays open until a non-admin can search.
- **screenshots:** spikes/sc1-graph/shots/sc1-connect-*.png
- **superseded by** the one-atlas-jjei run below.

## SC1  2026-12-04  site: one-atlas-jjei (Rovo on)  result: PASS for the admin half; non-admin PENDING
- **site:** `https://one-atlas-jjei.atlassian.net`, made with `forge site provision`, Rovo Search and Ask Rovo active, expires 2027-03-04. Project WRS.
- **measured:**
  - The connector was connected through Atlassian Administration → Connected apps (shots `sc1-demo-connect-1..5`).
  - One Document, carrying the word "quillmarrow" and associated with WRS-1, principal `ATLASSIAN_WORKSPACE`, was written and accepted at 08:22:48Z.
  - `op=index`: `NOT_INDEXED` at 08:22:52Z, `INDEXED` by 08:25:01Z (2 min 13 s or less).
  - Rovo Search for the word "quillmarrow" returns the Document as the top result; a search by its full title shows a Rovo overview that names it (shots `sc1-demo-search-1..2`).
  - Clicking the result opens `/browse/WRS-1` in a new tab (shots `sc1-demo-click-1..3`).
  - ECO-1679 (stuck at 0 objects) did not occur.
- **not checked:** the non-admin search check: **PENDING (needs a second user)**. The lead is adding one test user for all apps as one owner action; nobody was invited from here.
- **decision:**
  - The kill gate's admin half passes: write, index, search by word and title, and click-through all work. Go.
  - The principal question (`ATLASSIAN_WORKSPACE` or `EVERYONE`) stays open until the non-admin check runs.
  - Pre-index the video site well before filming (index time here was about 2 minutes, but ECO-1679 reports longer).

## SC2  2026-12-04  site: cg26-build  result: PASS (option A)
- **measured:** The issueContext lozenge from `dynamicProperties` shows on the collapsed panel, before any expand, for each work item.
  - WRS-2: green "Not your change".
  - WRS-3: yellow "Possibly yours".
  - WRS-4: green "Passing".
  - WRS-5 (no state): no lozenge.
  - A change takes effect on reload. WRS-3 flipped to "Not your change", and setting it to none cleared the lozenge.
  - The fetch log shows one `dynamicProperties` call per work item view. The key is read from `extension.issue.key`.
- **not checked:**
  - Live update without a reload.
  - The expand and collapse cycle (step 6).
  - Option B.
- **decision:** Option A. WP-F5 uses a per-issue lozenge from `dynamicProperties`; a reload shows the new state.
- **screenshots:** spikes/sc2-lozenge/shots/sc2-a-*.png

## SC3  2026-12-04  site: cg26-build  result: PASS
- **measured:**
  - Load test, from the web trigger to the SQL row:
    - 600 of 600 rows arrived, with 0 missing and 0 duplicates.
    - Post to row: p50 289 ms, p95 411 ms, max 2782 ms.
    - Receive to row: p95 462 ms.
    - The HTTP post itself: p95 280 ms.
    - Clock offset: 135 ms.
  - Seed speed: 214 of 214 rows, the last at 6.9 s (limit 480 s).
  - Body size:
    - 127 KB is accepted (202).
    - 129 KB is rejected (413).
    - A bad secret gets 401; a bad body gets 400.
  - Right after a deploy, the queue answered 400 once. It cleared after a redeploy.
- **decision:** The web trigger, queue and SQL ingest path meets the design limits as built.
- **logs:** load-test output kept in the session scratchpad; the numbers above are the record.
