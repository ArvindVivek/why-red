// Pure engine barrel (design 11, "Pure engine API"). No Forge imports anywhere under src/engine/.
// Named re-exports, not `export *`, so module-private helpers never leak or collide; the lead owns this file.
export * from './constants';
export { redact, REDACTED, REDACTION_RULES } from './redact';
export { normalize } from './normalize';
export { PATTERNS, classify, type ErrorPattern } from './patterns';
export { signatureOf } from './signature';
export { extractFailures, EMPTY_LOG_ERROR_LINE } from './extract';
export { workItemKeyOf } from './workItemKey';
export { parseJunit } from './junit';
export { tokens, jaccard, tokenJaccard } from './similarity';
export { signatureStats, groupSignatures, type SignatureStats, type CauseGroup } from './group';
export { kindFor } from './kinds';
export { issueActionsFor, commentTextFor } from './issueRules';
export { perTestCount } from './baseline';
export { verdictFor } from './verdict';
export { nextStepFor, nextStepWithoutCause, type NextStepContext } from './nextStep';
export { processRun, failureRecordsFor, CAUSE_ID_PREFIX, type ProcessResult } from './pipeline';
export { replay, runRecordOf, idemKeyOf, comparePayloads, DRY_JIRA_PREFIX, type ReplayOptions, type ReplayResult } from './replay';
export { rulesHash, rulesHashOf, rulesInput, canonicalJson, RULES_HASH_HEX_LEN } from './rulesHash';
