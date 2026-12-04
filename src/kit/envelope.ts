// The resolver result envelope (contract C14, v0.2.4). Forge hands a resolver's top-level `null`
// to `invoke` in the browser as `{}` (StillTrue, cg26-build, 2026-12-04: the raw invokeExtension
// body was {"body":{}}), and `undefined` the same way. Wrapping every result in an object keeps
// both: `{ __kitResult: 1, value }`, where `value` is absent for undefined and null for null.
// No imports, so both the backend (defineResolver) and the UI (invokeResolver) can use it.

export const KIT_RESULT_TAG = '__kitResult';

export type KitResultEnvelope = { [KIT_RESULT_TAG]: 1; value?: unknown };

/** Wrap a resolver's result so null and undefined reach the browser as themselves. */
export function wrapResult(value: unknown): KitResultEnvelope {
  return value === undefined ? { [KIT_RESULT_TAG]: 1 } : { [KIT_RESULT_TAG]: 1, value };
}

/** True for a value wrapResult made (after the JSON trip through Forge). */
export function isResultEnvelope(raw: unknown): raw is KitResultEnvelope {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) && (raw as Record<string, unknown>)[KIT_RESULT_TAG] === 1;
}

/**
 * The value inside an envelope: `null` stays null, an absent value is undefined. Anything that is
 * not an envelope (a resolver not defined with defineResolver) is returned unchanged.
 */
export function unwrapResult(raw: unknown): unknown {
  if (!isResultEnvelope(raw)) return raw;
  return Object.prototype.hasOwnProperty.call(raw, 'value') ? raw.value : undefined;
}
