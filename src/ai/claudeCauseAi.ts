// ClaudeCauseAI (design 5): the model may only merge a borderline pair or write a title. Every failure path,
// whether a non-ok kit result, a throw, a bad shape or a rejected answer, returns the rules answer instead,
// so a caller never sees an error and never waits on AI to make progress.
import { createHash } from 'node:crypto';
import { BRAND } from '../brand';
import type { CauseAI, CauseKind, CauseSummary } from '../contracts';
import { signatureOf } from '../engine/signature';
import { kit } from '../kitAdapter';
import { sqlCaps, type AiCaps } from './caps';
import { NAME_CAUSE_PROMPT, SAME_CAUSE_PROMPT, type PromptSpec } from './prompts';
import { rulesOnlyCauseAi } from './rulesOnlyCauseAi';
import { buildNameInput, buildPairInput, sanitizeReason, sanitizeTitle } from './sanitize';

type NameInput = CauseSummary & { kind: CauseKind; repoCount: number };

/** The same contract as CauseAI plus optional signatures. CauseSummary carries none, so without them the
 *  signature is computed from errorLine and frames with the engine's signatureOf (same value the pipeline stores). */
export interface ClaudeCauseAi extends CauseAI {
  sameCause(
    a: CauseSummary,
    b: CauseSummary,
    signatures?: [string, string],
  ): Promise<{ same: boolean; reason: string; source: 'ai' | 'rules' }>;
  nameCause(c: NameInput, signatures?: string[]): Promise<{ title: string; source: 'ai' | 'rules' }>;
}

/** Answers kept so the same pair or cause set never asks twice. Only sanitized AI answers are stored. */
export interface AiCache {
  get(key: string): Promise<unknown | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export function memoryCache(): AiCache {
  const map = new Map<string, unknown>();
  return {
    async get(key) {
      return map.get(key);
    },
    async set(key, value) {
      map.set(key, value);
    },
  };
}

export interface ClaudeCauseAiOptions {
  caps?: AiCaps;
  cache?: AiCache;
  /** Event clock for the hourly cap; injected so tests control the hour. */
  now?: () => string;
}

const sha256 = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');

/** Changes whenever the prompt text, schema or token cap changes, so an old answer never answers a new prompt. */
export function promptHash(spec: PromptSpec): string {
  return sha256(JSON.stringify(spec));
}

/** Order-independent: (a, b) and (b, a) share one key. */
export function pairCacheKey(sigA: string, sigB: string, spec: PromptSpec = SAME_CAUSE_PROMPT): string {
  return sha256(`${[sigA, sigB].sort().join('\n')}\n${promptHash(spec)}`);
}

/** Over the sorted set of signatures, so a cause is named again only when its set changes. */
export function nameCacheKey(signatures: string[], spec: PromptSpec = NAME_CAUSE_PROMPT): string {
  return sha256(`${[...new Set(signatures)].sort().join('\n')}\n${promptHash(spec)}`);
}

/** One line, no content: logs and the job trace must never carry build log text. */
function logFallback(job: string, why: string): void {
  console.error(`[${BRAND.slug}] ${job} fell back to rules: ${why}`);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function claudeCauseAi(opts: ClaudeCauseAiOptions = {}): ClaudeCauseAi {
  const rules = rulesOnlyCauseAi();
  const cache = opts.cache ?? memoryCache();
  const now = opts.now ?? (() => new Date().toISOString());
  let caps = opts.caps;

  /** The kit call. Returns the raw parsed data, or null after logging why the rules answer is needed. */
  async function ask(spec: PromptSpec, user: string, cacheKey: string): Promise<unknown | null> {
    try {
      const res = await kit().getLlm().generateJSON<unknown>({
        job: spec.job,
        tier: 'fast',
        system: spec.system,
        user,
        schema: spec.schema,
        maxOutputTokens: spec.maxOutputTokens,
        cacheKey,
      });
      if (!res.ok) {
        logFallback(spec.job, res.reason);
        return null;
      }
      return res.data;
    } catch (err) {
      logFallback(spec.job, `threw ${err instanceof Error ? err.name : 'unknown'}`);
      return null;
    }
  }

  async function cached<T>(key: string, check: (v: unknown) => T | null): Promise<T | null> {
    try {
      const hit = await cache.get(key);
      return hit === undefined ? null : check(hit);
    } catch {
      return null; // a broken cache costs one call, never an answer
    }
  }

  async function remember(key: string, value: unknown): Promise<void> {
    try {
      await cache.set(key, value);
    } catch {
      // ignore: see cached()
    }
  }

  const asPair = (v: unknown): { same: boolean; reason: string } | null =>
    isRecord(v) && typeof v.same === 'boolean' && typeof v.reason === 'string'
      ? { same: v.same, reason: v.reason }
      : null;

  return {
    async sameCause(a, b, signatures) {
      const [sigA, sigB] = signatures ?? [signatureOf(a.errorLine, a.frames), signatureOf(b.errorLine, b.frames)];
      const key = pairCacheKey(sigA, sigB);
      const hit = await cached(key, asPair);
      if (hit) return { ...hit, source: 'ai' };

      try {
        caps ??= sqlCaps();
        if (!(await caps.allowPair(now()))) {
          logFallback(SAME_CAUSE_PROMPT.job, 'hourly pair cap');
          return rules.sameCause(a, b);
        }
      } catch (err) {
        logFallback(SAME_CAUSE_PROMPT.job, `cap check threw ${err instanceof Error ? err.name : 'unknown'}`);
        return rules.sameCause(a, b);
      }

      const data = await ask(SAME_CAUSE_PROMPT, buildPairInput(a, b), key);
      const shaped = asPair(data);
      const reason = shaped ? sanitizeReason(shaped.reason) : null;
      if (!shaped || reason === null) {
        if (data !== null) logFallback(SAME_CAUSE_PROMPT.job, 'answer rejected');
        return rules.sameCause(a, b);
      }
      const answer = { same: shaped.same, reason };
      await remember(key, answer);
      return { ...answer, source: 'ai' };
    },

    async nameCause(c, signatures) {
      const key = nameCacheKey(signatures ?? [signatureOf(c.errorLine, c.frames)]);
      const hit = await cached(key, (v) => (isRecord(v) && typeof v.title === 'string' ? v.title : null));
      if (hit) return { title: hit, source: 'ai' };

      const data = await ask(NAME_CAUSE_PROMPT, buildNameInput(c), key);
      const title = isRecord(data) ? sanitizeTitle(data.title) : null;
      if (title === null) {
        if (data !== null) logFallback(NAME_CAUSE_PROMPT.job, 'answer rejected');
        return rules.nameCause(c);
      }
      await remember(key, { title });
      return { title, source: 'ai' };
    },
  };
}
