// The AI seam the pipeline imports: pick the implementation by mode, re-export the pieces.
import type { CauseAI } from '../contracts';
import { claudeCauseAi, type ClaudeCauseAiOptions } from './claudeCauseAi';
import { rulesOnlyCauseAi } from './rulesOnlyCauseAi';

/** 'rules' never touches the kit and never costs anything; 'ai' asks Claude and falls back to rules on any trouble. */
export function aiFor(mode: 'ai' | 'rules', opts?: ClaudeCauseAiOptions): CauseAI {
  return mode === 'ai' ? claudeCauseAi(opts) : rulesOnlyCauseAi();
}

export { claudeCauseAi, memoryCache, nameCacheKey, pairCacheKey, promptHash } from './claudeCauseAi';
export type { AiCache, ClaudeCauseAi, ClaudeCauseAiOptions } from './claudeCauseAi';
export { createCaps, kvsCaps, kvsCounter, memoryCounter } from './caps';
export type { AiCaps, CapCounter } from './caps';
export { RULES_ONLY_REASON, RULES_TITLE_ERROR_MAX, rulesOnlyCauseAi, rulesTitle } from './rulesOnlyCauseAi';
export {
  buildInput,
  buildNameInput,
  buildPairInput,
  escapeData,
  sanitizeReason,
  sanitizeTitle,
} from './sanitize';
