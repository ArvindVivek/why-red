import type { Cause, CauseKind, PatternClass, Verdict } from './contracts';
export interface CauseCard {
  id: string; title: string; titleSource: 'ai' | 'rules'; kind: CauseKind; kindLabel: string; kindMeaning: string;
  kindEvidence: string; failureCount: number; repoCount: number; dayCount: number;
  jira: { key: string; url: string } | { banner: true } | { cardOnly: true };
  search: 'synced' | 'waiting' | 'error';
  searchVersion: number;           // graph_synced_version (design 6); not shown. Once connected, the card says "In Rovo search", "Adding to Rovo search" or "Search sync failed…" from `search`
  joins: { signatureHash: string; errorLine: string; joinedBy: 'exact' | 'fail_together' | 'ai'; reason: string }[];
  runTileIds: string[];            // one per red build in this cause, for the collapse animation
  simulated: boolean;
}
export interface Overview {
  counts: { redBuilds: number; causes: number; issues: number; banners: number; perTest: number };
  banner: { causeId: string; text: string; simulated: boolean } | null;
  causes: CauseCard[];              // ranked by failureCount * repoCount, descending
  connection: { connected: boolean; name?: string; synced: number; total: number; lastSyncAt?: string };
  evals: { weekA: EvalView | null; weekB: EvalView | null };
  ai: { mode: 'ai' | 'rules'; calls: number; costUsd: number };
  hasSampleData: boolean; source: 'weekA' | 'weekB' | 'live' | 'none';
}
export interface EvalView { precision: number; recall: number; causesFound: number; causesTotal: number;
  wrongNotYours: number; notYoursCoverage: number; rulesHash: string; frozen: boolean; ranAt: string; onSite: boolean;
  perCause: { trueCause: string; predicted: string; failures: number; purity: number }[] }
export interface CheckLogResult { errorLine: string; patternClass: PatternClass; signatureHash: string;
  match: { causeId: string; title: string } | null; aiTitle: string | null; note: string }
// webtriggerUrl and secretMasked are '' for a non-admin; hasSecret is all a non-admin learns about the secret.
export interface SetupView { isAdmin: boolean; webtriggerUrl: string; secretMasked: string; hasSecret: boolean;
  projectKey: string | null; issueTypeName: string | null; aiMode: 'ai' | 'rules' }
export interface VerdictView {
  state: 'none' | 'ready';
  verdict?: Verdict['verdict']; headline?: string; evidenceText?: string; evidenceRunUrl?: string | null;
  causes?: { title: string; kindLabel: string; kindMeaning: string; jiraKey: string | null; jiraUrl: string | null; evidenceText: string }[];
  nextStep?: string; checkedRunId?: string; checkedAt?: string;
}
// App resolver functions (src/resolvers/appResolver.ts), called from static/app with @forge/bridge invoke():
//   getOverview(): Overview
//   checkLog({ text }): CheckLogResult                       // ≤ 64 KB; no Jira writes
//   getSetup(): SetupView
//   revealSecret(): { secret: string }                      // admin only
//   rotateSecret(): { secretMasked: string }                // admin only
//   saveSettings({ projectKey, issueTypeName, aiMode }): SetupView   // admin only
//   sendTestPost(): { ok: boolean; message: string }
//   startSeed({ week: 'A' | 'B' }): { jobId: string }
//   removeSample(): { jobId: string }
//   activeSampleJob(): { jobId: string | null; kind?: 'load' | 'remove' }   // the caller's running Load or Remove, after a reload (kit C21); kind only with a jobId
//   sendOneMore(): { ok: boolean; message: string }
//   rescore({ week: 'A' | 'B' }): { jobId: string } | { allowed: false }
//   plus kit.getJob and kit.limits through registerKitResolvers(resolver)
// Verdict resolver (src/resolvers/verdictResolver.ts): getVerdict({ issueKey }): VerdictView
