#!/usr/bin/env bash
# Same Cause: tells your Jira site how this CI job ended, so it can say "this failure is not yours"
# when the same error already happened elsewhere.
#
# Run it as the LAST step of a job, even when the build failed (see github-actions.yml and
# bitbucket-pipelines.yml next to this file). It reads the standard variables your CI already sets,
# builds one JSON document and posts it to your Same Cause ingest URL.
#
# Settings you provide:
#   SAME_CAUSE_URL      the ingest URL shown on the Same Cause app page
#   SAME_CAUSE_SECRET   the secret shown on the same page (store it as a CI secret, never in the repo)
#   SAME_CAUSE_STATUS   how the job ended: success / failure (GitHub job.status) or passed / failed
#                       (on Bitbucket it is read from BITBUCKET_EXIT_CODE when you leave it empty)
#   SAME_CAUSE_LOG      path of the build log file (needed to report why a job failed)
# Optional:
#   SAME_CAUSE_JUNIT           path of a JUnit XML report
#   SAME_CAUSE_PR_OPENED_AT    GitHub only: github.event.pull_request.created_at
#   SAME_CAUSE_DEFAULT_BRANCH  the repo's main branch (default: origin/HEAD, else "main")
#   SAME_CAUSE_SHA             commit to report (default: GITHUB_SHA or BITBUCKET_COMMIT)
#   SAME_CAUSE_STARTED_AT      ISO UTC time the job started (default: now)
#   SAME_CAUSE_JOB             job name (default: GITHUB_JOB, else "build")
#   SAME_CAUSE_RUNNER_IMAGE    Bitbucket: the Docker image name (GitHub fills it from ImageOS/ImageVersion)
#   SAME_CAUSE_DRY_RUN=1       print the JSON instead of posting it (used by the tests)
#   SAME_CAUSE_JSON_TOOL       force "jq" or "python3" (default: jq if present, else python3)
#
# Reporting must never break a build: on any problem this prints one warning line and exits 0.
# The secret is only sent in the request header and is never printed.

set -euo pipefail

TAIL_BYTES=65536   # the ingest endpoint rejects log text over 64 KB, so we send only the end of the log
tmp=''

warn() { echo "same-cause: warning: $*. The build result is not affected." >&2; }

# Always leave the build alone: clean up, say what went wrong, and exit 0 whatever happened above.
finish() {
  local rc=$?
  [ -n "$tmp" ] && rm -rf -- "$tmp"
  [ "$rc" -ne 0 ] && warn "could not report this run (internal error $rc)"
  exit 0
}
trap finish EXIT

# Last 64 KB of a file, as valid UTF-8 without NUL bytes, so the JSON text is always legal.
# Cutting mid-character or odd bytes in logs would otherwise break the JSON.
tail_file() {
  local src="$1" dest="$2"
  : > "$dest"
  [ -n "$src" ] && [ -f "$src" ] || return 0
  if command -v iconv > /dev/null 2>&1; then
    # iconv -c drops invalid bytes (it may exit 1 when it does, which is fine here).
    # LC_ALL=C on tr: macOS tr stops with "Illegal byte sequence" on invalid UTF-8 in a UTF-8 locale.
    { tail -c "$TAIL_BYTES" -- "$src" | LC_ALL=C tr -d '\000' | iconv -c -f UTF-8 -t UTF-8 > "$dest"; } 2> /dev/null || true
  else
    { tail -c "$TAIL_BYTES" -- "$src" | LC_ALL=C tr -d '\000' > "$dest"; } 2> /dev/null || true
  fi
}

# 1. Which CI are we on? Everything below fills the same SC_* variables, whatever the CI.
if [ "${GITHUB_ACTIONS:-}" = "true" ]; then
  SC_CI=github
elif [ -n "${BITBUCKET_BUILD_NUMBER:-}" ]; then
  SC_CI=bitbucket
else
  warn "no supported CI found (GitHub Actions or Bitbucket Pipelines), nothing was reported"
  exit 0
fi

if [ "${SAME_CAUSE_DRY_RUN:-}" != "1" ] && { [ -z "${SAME_CAUSE_URL:-}" ] || [ -z "${SAME_CAUSE_SECRET:-}" ]; }; then
  warn "SAME_CAUSE_URL or SAME_CAUSE_SECRET is not set, nothing was reported"
  exit 0
fi

# 2. Pick the JSON tool before doing any work.
json_tool="${SAME_CAUSE_JSON_TOOL:-}"
if [ -z "$json_tool" ]; then
  if command -v jq > /dev/null 2>&1; then json_tool=jq; elif command -v python3 > /dev/null 2>&1; then json_tool=python3; fi
fi
case "$json_tool" in
  jq | python3) command -v "$json_tool" > /dev/null 2>&1 || json_tool='' ;;
  *) json_tool='' ;;
esac
if [ -z "$json_tool" ]; then
  warn "neither jq nor python3 is installed, nothing was reported"
  exit 0
fi

# 3. Read the CI's own variables.
SC_PR_NUMBER=''
SC_PR_TARGET=''
SC_PR_STATE=''
SC_PR_OPENED_AT=''
SC_RUNNER_IMAGE="${SAME_CAUSE_RUNNER_IMAGE:-}"
status_raw="${SAME_CAUSE_STATUS:-}"

if [ "$SC_CI" = "github" ]; then
  SC_REPO="${GITHUB_REPOSITORY:-}"
  # In a pull request run, GITHUB_REF_NAME is "12/merge"; the real branch is GITHUB_HEAD_REF.
  SC_BRANCH="${GITHUB_HEAD_REF:-${GITHUB_REF_NAME:-}}"
  SC_SHA="${SAME_CAUSE_SHA:-${GITHUB_SHA:-}}"
  SC_JOB="${SAME_CAUSE_JOB:-${GITHUB_JOB:-build}}"
  SC_ATTEMPT="${GITHUB_RUN_ATTEMPT:-1}"
  SC_RUN_ID="${GITHUB_RUN_ID:-}"
  SC_RUN_URL="${GITHUB_SERVER_URL:-https://github.com}/${SC_REPO}/actions/runs/${SC_RUN_ID}"
  if [ -z "$SC_RUNNER_IMAGE" ] && [ -n "${ImageOS:-}${ImageVersion:-}" ]; then
    SC_RUNNER_IMAGE="${ImageOS:-}${ImageOS:+${ImageVersion:+-}}${ImageVersion:-}"
  fi
  case "${GITHUB_EVENT_NAME:-}" in
    pull_request*)
      SC_PR_NUMBER="${SAME_CAUSE_PR_NUMBER:-}"
      if [ -z "$SC_PR_NUMBER" ] && [[ "${GITHUB_REF:-}" =~ ^refs/pull/([0-9]+)/ ]]; then SC_PR_NUMBER="${BASH_REMATCH[1]}"; fi
      SC_PR_TARGET="${GITHUB_BASE_REF:-}"
      SC_PR_STATE="${SAME_CAUSE_PR_STATE:-open}"
      SC_PR_OPENED_AT="${SAME_CAUSE_PR_OPENED_AT:-}"
      ;;
  esac
else
  SC_REPO="${BITBUCKET_REPO_FULL_NAME:-}"
  SC_BRANCH="${BITBUCKET_BRANCH:-${BITBUCKET_TAG:-}}"
  SC_SHA="${SAME_CAUSE_SHA:-${BITBUCKET_COMMIT:-}}"
  SC_JOB="${SAME_CAUSE_JOB:-build}"
  SC_ATTEMPT="${BITBUCKET_STEP_RUN_NUMBER:-1}"
  uuid="${BITBUCKET_PIPELINE_UUID:-${BITBUCKET_BUILD_NUMBER}}"
  uuid="${uuid#\{}"
  SC_RUN_ID="${uuid%\}}"
  SC_RUN_URL="https://bitbucket.org/${SC_REPO}/pipelines/results/${BITBUCKET_BUILD_NUMBER}"
  if [ -n "${BITBUCKET_PR_ID:-}" ]; then
    SC_PR_NUMBER="${BITBUCKET_PR_ID}"
    SC_PR_TARGET="${BITBUCKET_PR_DESTINATION_BRANCH:-}"
    SC_PR_STATE=open
  fi
  # Bitbucket does not tell a pipeline when its pull request was opened, so prOpenedAt stays null.
  if [ -z "$status_raw" ] && [ -n "${BITBUCKET_EXIT_CODE:-}" ]; then status_raw="${BITBUCKET_EXIT_CODE}"; fi
fi

case "$SC_PR_NUMBER" in '' | *[!0-9]*) SC_PR_NUMBER='' ;; esac
case "$SC_ATTEMPT" in '' | *[!0-9]*) SC_ATTEMPT=1 ;; esac
case "$SC_PR_STATE" in open | closed | merged) ;; *) SC_PR_STATE='' ;; esac

case "$status_raw" in
  success | passed | 0) SC_STATUS=passed ;;
  cancelled | canceled | skipped)
    echo "same-cause: the job was ${status_raw}, nothing was reported."
    exit 0
    ;;
  '') warn "SAME_CAUSE_STATUS is empty, nothing was reported"; exit 0 ;;
  *) SC_STATUS=failed ;;
esac

SC_DEFAULT_BRANCH="${SAME_CAUSE_DEFAULT_BRANCH:-}"
if [ -z "$SC_DEFAULT_BRANCH" ]; then
  SC_DEFAULT_BRANCH="$(git symbolic-ref --short refs/remotes/origin/HEAD 2> /dev/null || true)"
  SC_DEFAULT_BRANCH="${SC_DEFAULT_BRANCH#origin/}"
  SC_DEFAULT_BRANCH="${SC_DEFAULT_BRANCH:-main}"
fi

# The commits on this branch that are not on the default branch yet. This needs real history:
# on a shallow clone it fails and we send an empty list (GitHub: use fetch-depth: 0).
SC_BRANCH_SHAS="$(git rev-list --max-count=50 "origin/${SC_DEFAULT_BRANCH}..HEAD" 2> /dev/null || true)"

SC_STARTED_AT="${SAME_CAUSE_STARTED_AT:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"

# 4. Failed runs carry the end of the log and of the JUnit report; passed runs carry neither.
tmp="$(mktemp -d)"
SC_LOG_FILE="$tmp/log.txt"
SC_JUNIT_FILE="$tmp/junit.xml"
: > "$SC_LOG_FILE"
: > "$SC_JUNIT_FILE"
if [ "$SC_STATUS" = "failed" ]; then
  tail_file "${SAME_CAUSE_LOG:-}" "$SC_LOG_FILE"
  tail_file "${SAME_CAUSE_JUNIT:-}" "$SC_JUNIT_FILE"
fi

export SC_CI SC_REPO SC_BRANCH SC_DEFAULT_BRANCH SC_SHA SC_BRANCH_SHAS SC_PR_NUMBER SC_PR_TARGET SC_PR_STATE \
  SC_PR_OPENED_AT SC_JOB SC_ATTEMPT SC_RUN_ID SC_RUN_URL SC_RUNNER_IMAGE SC_STATUS SC_STARTED_AT \
  SC_LOG_FILE SC_JUNIT_FILE

# 5. Build the JSON. Both tools do the same thing and escape every string properly
# (quotes, backslashes, control characters).
payload="$tmp/payload.json"
if [ "$json_tool" = "jq" ]; then
  jq -n --rawfile log "$SC_LOG_FILE" --rawfile junit "$SC_JUNIT_FILE" '
    def nn: if . == "" then null else . end;
    $ENV as $e
    | {
        ci: $e.SC_CI,
        repo: $e.SC_REPO,
        branch: $e.SC_BRANCH,
        defaultBranch: $e.SC_DEFAULT_BRANCH,
        sha: $e.SC_SHA,
        branchShas: ($e.SC_BRANCH_SHAS | split("\n") | map(select(. != ""))),
        prNumber: ($e.SC_PR_NUMBER | if . == "" then null else tonumber end),
        prTarget: ($e.SC_PR_TARGET | nn),
        prState: ($e.SC_PR_STATE | nn),
        prOpenedAt: ($e.SC_PR_OPENED_AT | nn),
        job: $e.SC_JOB,
        attempt: ($e.SC_ATTEMPT | tonumber),
        runId: $e.SC_RUN_ID,
        runUrl: $e.SC_RUN_URL,
        runnerImage: ($e.SC_RUNNER_IMAGE | nn),
        status: $e.SC_STATUS,
        startedAt: $e.SC_STARTED_AT
      }
    + (if $log != "" then {logTail: $log} else {} end)
    + (if $junit != "" then {junitXml: $junit} else {} end)' > "$payload"
else
  python3 -I -c '
import json, os, sys
e = os.environ
def s(k):
    return e.get(k, "") or None
def f(k):
    with open(e[k], "rb") as fh:
        return fh.read().decode("utf-8", "replace")
doc = {
    "ci": e["SC_CI"], "repo": e["SC_REPO"], "branch": e["SC_BRANCH"], "defaultBranch": e["SC_DEFAULT_BRANCH"],
    "sha": e["SC_SHA"], "branchShas": [x for x in e["SC_BRANCH_SHAS"].split("\n") if x],
    "prNumber": int(e["SC_PR_NUMBER"]) if e["SC_PR_NUMBER"] else None,
    "prTarget": s("SC_PR_TARGET"), "prState": s("SC_PR_STATE"), "prOpenedAt": s("SC_PR_OPENED_AT"),
    "job": e["SC_JOB"], "attempt": int(e["SC_ATTEMPT"]), "runId": e["SC_RUN_ID"], "runUrl": e["SC_RUN_URL"],
    "runnerImage": s("SC_RUNNER_IMAGE"), "status": e["SC_STATUS"], "startedAt": e["SC_STARTED_AT"],
}
log, junit = f("SC_LOG_FILE"), f("SC_JUNIT_FILE")
if log:
    doc["logTail"] = log
if junit:
    doc["junitXml"] = junit
json.dump(doc, sys.stdout, indent=2)
sys.stdout.write("\n")
' > "$payload"
fi

# 6. Print (dry run) or post.
if [ "${SAME_CAUSE_DRY_RUN:-}" = "1" ]; then
  cat "$payload"
  exit 0
fi

if curl --fail --silent --show-error --max-time 20 \
  -H "Content-Type: application/json" -H "X-Same-Cause-Secret: $SAME_CAUSE_SECRET" \
  --data-binary @"$payload" "$SAME_CAUSE_URL" > /dev/null 2> "$tmp/curl.err"; then
  echo "same-cause: reported this ${SC_STATUS} run."
else
  rc=$?
  warn "could not post this run (curl exit $rc)"
fi
exit 0
