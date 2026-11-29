// The ingest web trigger (design 3.1 `ingest`, design 9). CI posts one JSON run per job. The checks run cheapest
// first: method, body size, secret, hourly rate, then validation. Every answer is JSON with one plain sentence,
// which the CI post script prints; details of a server error go to the console only.
import type { Store } from '../contracts';
import type { CapCounter } from '../ai/caps';
import { BRAND } from '../brand';
import { ingestPayload } from './ingestPayload';
import { secretsMatch } from './secret';
import { validatePayload } from './validate';

/** Design 9: a body over 128 KB gets 413. Two 64 KB logs plus the fields fit with JSON escaping to spare. */
export const BODY_MAX_BYTES = 128 * 1024;
/** Design 9: more than 600 posts per hour per install gets 429. A busy team's CI posts far fewer. */
export const POSTS_PER_HOUR = 600;
export const RATE_KEY = 'sc:rate';

export interface WebTriggerRequest {
  method?: string;
  /** Forge passes header names in lower case with a list of values. */
  headers?: Record<string, string[] | string | undefined>;
  body?: string;
}

export interface WebTriggerResponse {
  statusCode: number;
  headers: Record<string, string[]>;
  body: string;
}

export interface IngestTriggerDeps {
  getStore(): Promise<Store>;
  getSecret(): Promise<string | null>;
  counter: CapCounter;
  now?: () => number;
}

export const INGEST_MESSAGES = {
  accepted: 'Build received.',
  duplicate: 'This build was already received.',
  method: 'Send builds with POST.',
  tooBig: 'The build is too big. Send at most 128 KB.',
  secret: `Wrong or missing secret. Copy it from the ${BRAND.displayName} page in Jira.`,
  rate: 'Too many builds this hour. Try again next hour.',
  json: 'The body must be JSON.',
  failed: `${BRAND.displayName} could not take this build. Try again in a minute.`,
} as const;

function reply(statusCode: number, body: Record<string, unknown>): WebTriggerResponse {
  return { statusCode, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(body) };
}

function header(req: WebTriggerRequest, name: string): string | null {
  const want = name.toLowerCase();
  for (const [k, v] of Object.entries(req.headers ?? {})) {
    if (k.toLowerCase() !== want || v === undefined) continue;
    return Array.isArray(v) ? (v[0] ?? null) : v;
  }
  return null;
}

/** "2026-12-08-09" for the UTC hour (design 3.2 `sc:rate:{yyyy-mm-dd-hh}`). */
export function rateWindow(ms: number): string {
  return new Date(ms).toISOString().slice(0, 13).replace('T', '-');
}

export function makeIngestHandler(deps: IngestTriggerDeps): (req: WebTriggerRequest) => Promise<WebTriggerResponse> {
  const now = deps.now ?? Date.now;
  return async (req) => {
    try {
      if ((req.method ?? 'POST').toUpperCase() !== 'POST') return reply(405, { message: INGEST_MESSAGES.method });
      const raw = req.body ?? '';
      if (Buffer.byteLength(raw, 'utf8') > BODY_MAX_BYTES) return reply(413, { message: INGEST_MESSAGES.tooBig });
      if (!secretsMatch(header(req, BRAND.ingestSecretHeader), await deps.getSecret())) {
        return reply(401, { message: INGEST_MESSAGES.secret });
      }
      if ((await deps.counter.incr(RATE_KEY, rateWindow(now()))) > POSTS_PER_HOUR) {
        return reply(429, { message: INGEST_MESSAGES.rate });
      }
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        return reply(400, { message: INGEST_MESSAGES.json });
      }
      const v = validatePayload(body);
      if (!v.ok) return reply(400, { message: v.error });
      const out = await ingestPayload(v.payload, 'live', { store: await deps.getStore(), now });
      if (out.status === 'duplicate') return reply(409, { message: INGEST_MESSAGES.duplicate });
      return reply(202, { message: INGEST_MESSAGES.accepted, runId: out.runId });
    } catch (e) {
      console.error(`[${BRAND.slug}] ingest failed`, e);
      return reply(503, { message: INGEST_MESSAGES.failed });
    }
  };
}
