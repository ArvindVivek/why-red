# Why Red

**Your build is red. Is it your change? Why Red says "Not your change" on your Jira work item only with proof, files one Jira issue for the real cause instead of forty, and writes every cause into the Teamwork Graph.**

## What it does
- **On the developer's own Jira work item,** the sidebar says "Not your change" only with proof. The proof is the same failure on a run that cannot contain the change, for example "Also failed on main at 09:58 (run 4412), before your PR was opened." Without proof it says "Possibly yours" and names the first failing commit. AI never makes that call.
- **Behind the verdict,** Why Red groups failures from many builds and repos into their real causes, and files one Jira issue per lasting cause, by kind. Outside outages get a banner first. Later failures become one comment.
- **Every cause is written into the Atlassian Teamwork Graph,** linked to its work items, so Rovo Search and Chat can find it.
- **Input** is one `curl` step in GitHub Actions or Bitbucket Pipelines.
- **Built for Atlassian Codegeist 2026,** category Software Teams, bonus Best Teamwork Graph Integration.

## For judges
| | |
|---|---|
| Install link | `<INSTALL_LINK>` (placeholder until the production deploy) |
| Demo video | `<YOUTUBE_URL>` (placeholder; under 4:30) |
| Sample data | **Apps → Why Red → Load sample week**: real failure logs from eight sample repos, replayed as one week, plus 10 sample work items in project SHOP. **Remove sample data** deletes only what it created |
| Hold-out proof | **Load hold-out week** shows the score on a second set of real failure logs, with causes the rules had never seen. We chose the hold-out causes; the rules were frozen before any of its logs existed. **Paste a failed log** tries your own |
| Turn on search | An org admin goes to Atlassian Administration → Apps → Site → Connected apps → Why Red → Connections → Connect, once. The full steps are in the [judge guide](docs/judge-guide.md) (written Dec 10) |
| Data sent to Anthropic | Only when AI is on, and only for borderline groups and cause titles. What is sent: the **redacted** cleaned error line, top 3 stack frames and at most two log excerpts of 2 KB or less. No Jira content, no names or emails. "Rules only" mode sends nothing |
| One simulated cause | The Docker Hub 429 is produced by a local stub and labeled "Simulated for the demo". Every other log is real tool output |

## Status
- [x] Research, design and build plan written (2026-11-28): [docs/research.md](docs/research.md), [docs/design.md](docs/design.md), [docs/build-plan.md](docs/build-plan.md)
- [x] Video script and submission text drafted: [docs/video-script.md](docs/video-script.md), [docs/submission-form.md](docs/submission-form.md)
- [ ] Wave 0 scaffold and frozen contracts (Nov 29)
- [ ] Week A real-log capture (Nov 29–Dec 2)
- [ ] Engine: extract, group, kinds, verdict, pipeline (Nov 29–Dec 3)
- [ ] Owner unlock (deadline Dec 1, 18:00; if late, SC1 slips day for day)
- [ ] **Kill gate SC1:** a graph Document appears in Rovo Search on a fresh site (by Dec 3; the entry stops if it has not passed by Dec 6)
- [ ] Spikes SC2 (sidebar lozenge) and SC3 (ingest rate)
- [ ] Week A tuned; rules frozen (Dec 6)
- [ ] Week B hold-out captured (Dec 6 evening to Dec 7) and scored once (Dec 8 morning)
- [ ] Rival re-read (Dec 7); **go/no-go** (Dec 8, after the Week B score)
- [ ] Forge app deployed and seeded on the build site (Dec 8 afternoon)
- [ ] Acceptance checks 1–13 passing (Dec 10)
- [ ] Dec 11 checkpoint: end to end on a brand-new site
- [ ] Fresh-site installs from the judge guide (Dec 12–13)
- [ ] Production deploy and install link (Dec 14)
- [ ] Video (Dec 15–19)
- [ ] Devpost submission (Dec 20–21)

## Development
See [CLAUDE.md](CLAUDE.md) for the stack, commands and the full gate.

## License
[MIT](LICENSE)
