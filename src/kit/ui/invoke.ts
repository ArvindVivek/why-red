import { invoke } from '@forge/bridge';
import { unwrapResult } from '../envelope';

/**
 * v0.2.4. `invoke(key, payload)` for a resolver defined with `defineResolver` (kit backend): it
 * unwraps the kit envelope, so a resolver's `null` arrives as `null` and `undefined` as
 * `undefined`, never as the `{}` Forge makes of a bare null. A reply that is not an envelope is
 * returned unchanged. A resolver throw rejects, as with `invoke`.
 */
export async function invokeResolver<T = unknown>(key: string, payload?: Record<string, unknown>): Promise<T> {
  return unwrapResult(await invoke(key, payload)) as T;
}
