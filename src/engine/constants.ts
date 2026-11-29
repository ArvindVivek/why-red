// Engine tuning constants. Every value here is part of rules_hash (design 4.6), so changing one after the
// Dec 6 freeze invalidates the Week B score. Tune on Week A only (WP-E6). Each value says why it is what it is.

// ---- Extract (design 4.1-4.2) ----
/** sc_failure.signature_hash is CHAR(16): 64 bits keeps collisions negligible at our scale (thousands of signatures). */
export const SIGNATURE_HEX_LEN = 16;
/** Design 4.2: the first 3 frames identify the code path; deeper frames are runner noise that splits causes. */
export const FRAMES_MAX = 3;
/** sc_failure.error_line is VARCHAR(500); longer lines are cut so the row always fits. */
export const ERROR_LINE_MAX = 500;
/** Lines are classified on their first 4 KB only: real error text sits at the start of a line, and the cap bounds
 *  pattern work on untrusted logs (one minified 64 KB line would otherwise be scanned by every pattern in full). */
export const CLASSIFY_LINE_MAX = 4096;
/** Design 9: at most 4 KB of redacted excerpt per failure is stored; the full tail lives only in the queue event. */
export const EXCERPT_MAX_BYTES = 4096;
/** Design 9: logTail and junitXml are capped at 64 KB each, the same tail the CI snippet sends. */
export const LOG_TAIL_MAX_BYTES = 65536;
/** Design 9: branchShas comes from `git rev-list --max-count=50`, so more than 50 is never valid input. */
export const MAX_BRANCH_SHAS = 50;
/** Hex runs of 7+ characters are commit shas, object ids or addresses; shorter ones are often real words or codes. */
export const HEX_MIN_LEN = 7;

// ---- Grouping (design 4.3) ----
/** Start value from design 4.3 (Parry's method, research P9): 0.6 overlap of failing runs means they nearly always fail together. */
export const FAIL_TOGETHER_JACCARD = 0.6;
/** Below 3 failing runs, a high Jaccard overlap is likely chance (2 of 2 runs is 1.0), so we need more data before merging. */
export const MIN_RUNS_FOR_FAIL_TOGETHER = 3;
/** Error lines sharing 90% of tokens differ only in noise the normalizer missed, so code merges them without AI. */
export const MERGE_IN_CODE = 0.9;
/** Under 50% shared tokens the lines describe different failures; asking AI would only add false merges and cost. */
export const BORDERLINE_LOW = 0.5;

// ---- Issue rules (design 4.4) ----
/** A code regression is real once main fails twice in a row from commit X: one failure could still be a flake. */
export const REGRESSION_ISSUE_AT_MAIN_FAILURE = 2;
/** Design 4.4: a build machine change is filed at the 3rd failure, enough to rule out a one-off broken runner. */
export const ENV_ISSUE_AT_FAILURE = 3;
/** Design 4.4: random failures seen on 2 separate UTC days recur; a one-day flake gets no issue. */
export const FLAKY_ISSUE_DAYS = 2;
/** Design 4.4 (Red Hat, research P13): outside outages are usually transient; only 3 separate days deserve a Bug. */
export const OUTAGE_ISSUE_DAYS = 3;
/** Design 4.4: at most one comment per cause per 30 minutes of event time, so a burst of failures is one comment. */
export const COMMENT_WINDOW_MIN = 30;
/** Design 1.2: the outage banner shows while the cause was active in the last 24 hours of event time. */
export const BANNER_WINDOW_HOURS = 24;
/** Design 4.4: the Bug description lists up to 5 example run links; more is noise in a Jira description. */
export const MAX_EXAMPLE_RUNS = 5;

// ---- Retention (design 9) ----
/** Design 9: live runs, failures and verdicts are kept 30 days; causes stay with their counts. */
export const RETENTION_DAYS = 30;
