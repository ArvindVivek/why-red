// FROZEN app contract (design.md section 11). Only the lead changes this file, and re-briefs every affected agent.
// 2026-12-04 (lead-approved, no type change): "Send one more failure" stores its build with source 'weekA', not
// 'live', so removeSource('weekA') ("Remove sample data") removes it. 'live' means builds posted by a real CI only.
// Same day (lead-approved, optional and backward-compatible): removeSource(source, alsoRunIds?) also removes the
// listed runs of any source. Unseed passes the one-more build that earlier versions stored as 'live'.
export type Ci = 'github' | 'bitbucket' | 'seed' | 'other';
export type RunSource = 'weekA' | 'weekB' | 'live';
export interface IngestPayload {
  ci: Ci; repo: string; branch: string; defaultBranch: string; sha: string;
  branchShas?: string[];                 // git rev-list --max-count=50 origin/<default>..HEAD
  prNumber?: number | null; prTarget?: string | null; prState?: 'open' | 'closed' | 'merged' | null;
  prOpenedAt?: string | null;            // ISO; GitHub only
  job: string; attempt: number; runId: string; runUrl: string; runnerImage?: string | null;
  status: 'failed' | 'passed'; startedAt: string;
  logTail?: string; junitXml?: string;   // failed runs only; ≤ 64 KB each
  simulated?: boolean;
}
export interface RunRecord extends Omit<IngestPayload, 'logTail' | 'junitXml'> {
  id: string; idemKey: string; workItemKey: string | null; source: RunSource; receivedAt: string;
}
export type PatternClass = 'network' | 'rate_limit' | 'missing_tool' | 'assertion' | 'exception' | 'timeout'
  | 'lock' | 'oom' | 'compile' | 'port' | 'dependency' | 'other';
export interface ExtractedFailure {
  testName: string | null; errorLine: string; patternClass: PatternClass;
  frames: string[]; excerpt: string; signatureHash: string;
}
export interface FailureRecord extends ExtractedFailure { id: string; runId: string; }
export type CauseKind = 'code_regression' | 'environment_change' | 'recurring_flaky' | 'outside_outage' | 'unsure';
export type CauseState = 'open' | 'banner' | 'quiet' | 'fixed';
export interface Cause {
  id: string; kind: CauseKind; kindEvidence: string; title: string; titleSource: 'ai' | 'rules';
  state: CauseState; jiraKey: string | null; firstSeenAt: string; updatedAt: string;
  firstBadSha: string | null; fixedSha: string | null; signatureHashes: string[];
  joins: { signatureHash: string; joinedBy: 'exact' | 'fail_together' | 'ai'; reason: string }[];
  failureCount: number; repoCount: number; dayCount: number; lastCommentEventAt: string | null;
  version: number; simulated: boolean;
}
export type EvidenceType = 'main_before_pr' | 'main_before_run' | 'other_branch' | 'other_repo';
export interface Verdict {
  runId: string; workItemKey: string; verdict: 'not_yours' | 'possibly_yours' | 'passing';
  evidenceType: EvidenceType | null; evidenceRunId: string | null; evidenceText: string;
  nextStep: string; causeIds: string[]; computedAt: string;
}
export type IssueAction =
  | { type: 'create'; causeId: string; summary: string; description: string /* plain text; jira/ converts to ADF */;
      throughEventAt: string /* newest failure the description covers; the writer logs it as the comment baseline */ }
  | { type: 'comment'; causeId: string; jiraKey: string; runIds: string[]; throughEventAt: string }
  | { type: 'banner'; causeId: string }
  | { type: 'none'; causeId: string; reason: string };
export interface CauseSummary { errorLine: string; frames: string[]; excerpts: string[]; patternClass: PatternClass; }
export interface CauseAI {
  sameCause(a: CauseSummary, b: CauseSummary): Promise<{ same: boolean; reason: string; source: 'ai' | 'rules' }>;
  nameCause(c: CauseSummary & { kind: CauseKind; repoCount: number }): Promise<{ title: string; source: 'ai' | 'rules' }>;
}
export interface Store {                                   // memoryStore.ts (tests, eval) and sqlStore.ts (Forge)
  insertRun(r: RunRecord): Promise<{ inserted: boolean }>; // false on duplicate idemKey
  insertFailures(f: FailureRecord[]): Promise<void>;
  runs(filter: { repo?: string; branch?: string; workItemKey?: string; signatureHash?: string; since?: string }): Promise<RunRecord[]>;
  failures(filter: { runId?: string; signatureHash?: string; causeId?: string }): Promise<FailureRecord[]>;
  causeBySignature(hash: string): Promise<Cause | null>;
  causes(filter?: { state?: CauseState; staleGraph?: boolean }): Promise<Cause[]>;
  upsertCause(c: Cause): Promise<void>;                     // bumps version
  claimJiraCreate(causeId: string): Promise<boolean>;
  setJiraKey(causeId: string, key: string | null, state: 'created' | 'failed'): Promise<void>;
  putVerdict(v: Verdict): Promise<void>;
  latestVerdict(workItemKey: string): Promise<Verdict | null>;
  logComment(causeId: string, throughEventAt: string, runCount: number): Promise<void>;
  markGraphSynced(causeId: string, version: number): Promise<void>;
  resetGraphSync(): Promise<void>;
  removeSource(source: RunSource, alsoRunIds?: string[]): Promise<number>; // alsoRunIds: runs of any source to remove with it
  setPrOpenedAt(repo: string, prNumber: number, openedAt: string): Promise<number>; // fills NULL pr_opened_at only; returns rows changed (6.7)
}
// Pure engine API (src/engine/index.ts)
export declare function redact(text: string): string;
export declare function normalize(text: string): string;
export declare function extractFailures(p: IngestPayload): ExtractedFailure[];
export declare function signatureOf(errorLine: string, frames: string[]): string;
export declare function workItemKeyOf(branch: string, prTitle?: string): string | null;   // /[A-Z][A-Z0-9]+-\d+/
export declare function kindFor(cause: Cause, runs: RunRecord[], failures: FailureRecord[]): { kind: CauseKind; evidence: string; firstBadSha: string | null; fixedSha: string | null };
export declare function issueActionsFor(cause: Cause, runs: RunRecord[], failures: FailureRecord[], lastCommentEventAt: string | null): IssueAction[];
export declare function verdictFor(run: RunRecord, runs: RunRecord[], failuresByRun: Map<string, FailureRecord[]>, causeBySignature: Map<string, Cause>): Verdict;
export declare function nextStepFor(v: Pick<Verdict, 'verdict'>, cause: Cause, ctx: { sha7: string; errorLine: string; passedSameSha: boolean }): string;
export declare function perTestCount(runs: RunRecord[], failures: FailureRecord[]): number;
export declare function rulesHash(): string;
export declare function processRun(store: Store, ai: CauseAI, run: RunRecord, extracted: ExtractedFailure[]): Promise<{ causeIds: string[]; actions: IssueAction[]; verdicts: Verdict[] }>;
// opts: { source?: RunSource (default 'weekA'); dryJira?: boolean (default true: fake EVAL-n keys so later runs see filed issues) }.
// verdicts: every verdict computed along the way, which the eval scores.
export declare function replay(payloads: IngestPayload[], ai: CauseAI, store?: Store,
  opts?: { source?: RunSource; dryJira?: boolean }): Promise<{ store: Store; actions: IssueAction[]; verdicts: Verdict[] }>;
