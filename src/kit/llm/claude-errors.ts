// Maps a failed Claude call to an InternalCode (contract C2), ported from the Kitchen Labs kit's
// anthropicErrorFromStatus and toAIError. Nothing here logs or keeps error text: the caller
// logs only the code and the HTTP status.
import { APIConnectionError, APIConnectionTimeoutError, APIError, APIUserAbortError } from '@anthropic-ai/sdk';
import type { InternalCode } from '../types';

// An empty credit balance comes back as a 400 whose message names the credit balance.
const CREDIT_BALANCE = /credit balance/i;

/** Maps a non-2xx status from the Messages API. `detail` is the error body or message text,
 *  used only to spot a credit-balance 400; it is never stored. */
export function codeFromStatus(status: number, detail = ''): InternalCode {
  if (status === 401 || status === 403) return 'not_configured';
  // Retrying cannot help an empty balance (a 402 billing_error, or a credit-balance 400).
  if (status === 402 || (status === 400 && CREDIT_BALANCE.test(detail))) return 'paused';
  if (status === 429) return 'busy';
  if (status === 413) return 'too_long';
  // 529 is "overloaded", and lands here with every other 5xx.
  if (status >= 500) return 'unavailable';
  return 'failed';
}

function errorDetail(err: APIError): string {
  let body: string;
  try {
    body = JSON.stringify(err.error) ?? '';
  } catch {
    body = '';
  }
  return `${err.message} ${body}`;
}

/** Maps anything thrown during a Claude call. Order matters: the SDK's connection, timeout and
 *  abort errors are APIError subclasses without a status. */
export function codeFromError(err: unknown): InternalCode {
  if (err instanceof APIConnectionTimeoutError) return 'timeout';
  if (err instanceof APIUserAbortError) return 'cancelled';
  if (err instanceof APIConnectionError) return 'unavailable';
  if (err instanceof APIError && typeof err.status === 'number') {
    // billing_error is the stable type for an empty balance, whatever the status and wording.
    if (err.type === 'billing_error') return 'paused';
    return codeFromStatus(err.status, errorDetail(err));
  }
  const name = (err as { name?: unknown } | null)?.name;
  if (name === 'TimeoutError') return 'timeout';
  if (name === 'AbortError') return 'cancelled';
  // fetch() rejects with a TypeError when the network or DNS fails.
  if (err instanceof TypeError) return 'unavailable';
  return 'failed';
}
