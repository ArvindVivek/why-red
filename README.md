# Why Red

**Your build is red. Is it your change? Why Red says "Not your change" on your Jira work item only with proof, files one Jira issue for the real cause instead of forty, and writes every cause into the Teamwork Graph.**

## What it does
- **On the developer's own Jira work item,** the sidebar says "Not your change" only with proof. The proof is the same failure on a run that cannot contain the change, for example "Also failed on main at 09:58 (run 4412), before your PR was opened." Without proof it says "Possibly yours" and names the first failing commit. AI never makes that call.
- **Behind the verdict,** Why Red groups failures from many builds and repos into their real causes, and files one Jira issue per lasting cause, by kind. Outside outages get a banner first. Later failures become one comment.
- **Every cause is written into the Atlassian Teamwork Graph,** linked to its work items, so Rovo Search and Chat can find it.
- **Input** is one `curl` step in GitHub Actions or Bitbucket Pipelines.
- **Built for Atlassian Codegeist 2026,** category Apps for Software Teams, bonus Best Teamwork Graph Integration.

## For judges
| | |
|---|---|
| Install link | `<INSTALL_LINK>` (placeholder until the production deploy) |
| Demo video | `<YOUTUBE_URL>` (placeholder; under 3 minutes) |
| Sample data | **Apps → Why Red → Load sample week**: real failure logs from eight sample repos, replayed as one week, plus 10 sample work items in project SHOP. **Remove sample data** deletes only what it created |
| Hold-out proof | **Load hold-out week** shows the score on a second set of real failure logs, with causes the rules had never seen. We chose the hold-out causes; the rules were frozen before any of its logs existed. **Paste a failed log** tries your own |
| Turn on search | Needs Rovo on the site. An org admin goes to Atlassian Administration → Connectors → Add connector → choose the site → Why Red causes → Connect, once. Without Rovo the site shows "Not available" there, and everything except search still works. The [judge guide](docs/judge-guide.md) walks through the app step by step |
| Data sent to Anthropic | Only when AI is on, and only for borderline groups and cause titles. What is sent: the **redacted** cleaned error line, top 3 stack frames and at most two log excerpts of 2 KB or less. No Jira content, no names or emails. "Rules only" mode sends nothing |
| One simulated cause | The Docker Hub 429 is produced by a local stub and labeled "Simulated for the demo". Every other log is real tool output |

## Status
- [x] Research, design and build plan written (2026-11-28): [docs/research.md](docs/research.md), [docs/design.md](docs/design.md), [docs/build-plan.md](docs/build-plan.md)
- [x] Video script and submission text drafted: [docs/video-script.md](docs/video-script.md), [submission/SUBMISSION.md](submission/SUBMISSION.md)
- [x] Scaffold, frozen contracts, engine (extract, group, kinds, verdict, pipeline) and Week A real-log capture
- [x] Kill gate SC1 (a graph Document appears in Rovo Search) passed for an admin; the non-admin check waits on a second user
- [x] Spikes SC2 (sidebar verdict) and SC3 (ingest rate) passed; Week A tuned (6 of 6 causes, 0 wrong groupings)
- [x] Deployed: production install link, sample data, sidebar verdict, Rovo Search connector and Rovo agent
- [x] Fresh-site install from the judge guide (cg26-clean, no Rovo, 2026-12-05)
- [x] Week B hold-out captured after the freeze and scored once: 4 of 5 causes, 0 wrong groupings
- [ ] Video (footage Dec 15 to 17) and Devpost submission

## Development
See [CLAUDE.md](CLAUDE.md) for the stack, commands and the full gate.

## License
[MIT](LICENSE)
