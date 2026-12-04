# Distribution answers

December 4, 2026. These are the answers for the app's Distribution page in the Atlassian developer console (Why Red, app id `ed386fb7-b798-4cbd-924a-a26af1f93145`). **Saved on December 4, 2026, with distribution set to "Sharing with anyone".** The install link is kept outside this public repo.

The links below work only once the repo is public. That waits on two things:
- a secret audit of the full git history;
- the lead's go.

Enter the answers on the Distribution page after that.

## Sharing

| Field | Answer | Why |
| --- | --- | --- |
| Distribution status / sharing | **Sharing with anyone** | Judges are outside our organization, and the other choice (our own organization only) would refuse their install. Sharing makes an install link; it does not list the app on the Marketplace. |

## Vendor and contacts

| Field | Answer |
| --- | --- |
| Vendor (company) name | Arvind Vivekanandan |
| Vendor website | https://github.com/ArvindVivek/why-red |
| Support contact (email or URL) | arvind.vivekk@gmail.com |
| Privacy policy URL | https://github.com/ArvindVivek/why-red/blob/main/docs/privacy.md |
| Terms of use URL | https://github.com/ArvindVivek/why-red/blob/main/docs/terms.md |

## Personal data

| Question | Answer | Basis |
| --- | --- | --- |
| Does the app store or process End-User Personal Data? | **Yes, account ids only.** | <ul><li>`kit_job.owner_account_id` records who started a job.</li><li>The seed job payload carries the clicker's account id as the sample project lead.</li><li>CI payloads have no author or email fields (design 9).</li><li>No names, emails or photos are stored.</li></ul> |
| Where is it stored? | Atlassian-hosted Forge storage only (Forge SQL and Forge KVS). The CI secret uses `kvs.setSecret`. | No app-owned servers or databases. |
| Is any data sent outside Atlassian? | **Yes, but only AI requests while AI is on.** They go to `https://api.anthropic.com`, the only `external.fetch` entry in `manifest.yml`. | <ul><li>A request holds the redacted error line, up to 3 frames and at most two excerpts of 2 KB or less (`src/ai/sanitize.ts`).</li><li>No Jira content and no account ids are sent.</li><li>"Rules only" in Setup sends nothing.</li></ul> |
| Does the app use the Personal Data Reporting API? | **Yes.** A weekly trigger reports every stored account id and blanks the ids Atlassian reports as closed. | <ul><li>Kit `makePersonalDataHandler` (contract C20) reports `kit_job.owner_account_id` and blanks it for closed accounts.</li><li>`src/privacy/adapter.ts` adds the `lead` in each `sc.seed` job payload (and the unused per-person AI paste counter), and blanks or deletes them.</li><li>Manifest: scope `report:personal-data`, trigger `privacy-report` (interval week).</li></ul> |
| Data retention and deletion | <ul><li>Live builds, failures and verdicts: 30 days (`RETENTION_DAYS`, `src/jobs/retention.ts`).</li><li>Everything else is kept until uninstall, and uninstall deletes all Forge storage.</li><li>"Remove sample data" deletes the sample project, its issues and comments, and the sample rows.</li><li>Jira issues the app filed stay in the customer's project.</li></ul> | Pass Muster's live uninstall on one-atlas-jjei (Dec 4) wiped Forge SQL and KVS. That is Forge platform behavior, not checked on Why Red itself. |
| Data residency | Follows Forge hosted storage for the site. | |

## After saving
1. Copy the install link the page shows.
2. Only after the lead's go, test the link on cg26-build as the site admin: install, open Why Red, and load the sample week.
3. Expect 136 red builds → 6 causes → 5 Jira issues + 1 banner on the first load.
   - 135 is also correct: that is the count with no earlier "Send one more failure".
