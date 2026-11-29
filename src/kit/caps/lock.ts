// The lease lock from contract C5. KVS has no atomic increment, and its conditional writes
// (transact() conditions) work only on custom entities, never on plain keys. So each
// read-modify-write of a cap key runs under a lock key written with FAIL_IF_EXISTS, the one
// atomic test-and-set plain keys have. The lock is generic so other modules (the eval re-run
// marker) reuse it.
//
// Residual risk, without a compare-and-delete on plain keys:
// - Releasing reads the lock and deletes it only when the owner is ours. If our lease ran out
//   between that read and the delete and another caller took the lock in that gap, we delete
//   theirs. The TTL (60 s) is far above any fn here (a few KVS calls, under 2 s even when record()
//   waits for the global lock), so the lease never runs out while we hold it.
// - Breaking a stale lock needs the break claim below. If the sweeper removes the stale key and a
//   new caller takes the lock between the breaker's re-read and its delete, the breaker deletes
//   the new lock. That is one KVS round trip, after a crash, and the Console spend limit stays
//   the hard stop.
import { kvs } from '../internal/runtime';
import {
  LOCK_GIVE_UP_MS,
  LOCK_TRIES,
  LOCK_TTL_SECONDS,
  LOCK_WAIT_MAX_MS,
  LOCK_WAIT_MIN_MS,
} from '../config';
import { now, random, sleep } from '../internal/clock';
import { newId } from '../internal/hash';
import { logWarn } from '../internal/log';

interface LockValue { owner: string; expiresAt: number }

const LOCK_TTL = { value: LOCK_TTL_SECONDS, unit: 'SECONDS' } as const;

/** One FAIL_IF_EXISTS write. Any failure counts as "someone else holds it". */
async function tryTake(lockKey: string, owner: string): Promise<boolean> {
  const value: LockValue = { owner, expiresAt: now() + LOCK_TTL_SECONDS * 1000 };
  try {
    await kvs.set(lockKey, value, { keyPolicy: 'FAIL_IF_EXISTS', ttl: LOCK_TTL });
    return true;
  } catch {
    return false;
  }
}

// A value without a usable expiresAt cannot be a live lock this kit wrote.
const isStale = (holder: Partial<LockValue>): boolean =>
  typeof holder.expiresAt !== 'number' || holder.expiresAt <= now();

// The kit's owners are UUIDs; anything else (a value this kit did not write) shares one claim key,
// which also keeps the key inside KVS's allowed characters.
const claimKey = (lockKey: string, holder: Partial<LockValue>): string =>
  `${lockKey}:break:${typeof holder.owner === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(holder.owner) ? holder.owner : 'unknown'}`;

/**
 * Win the right to break one stale lock. The claim outlives the race and is never deleted by its
 * winner; its TTL clears it. A breaker that crashed mid-break leaves its claim behind, and an
 * expired claim can linger unswept like any key, so a claim past its own lease is cleared here
 * and the next try claims afresh.
 */
async function claimBreak(key: string): Promise<boolean> {
  if (await tryTake(key, newId())) return true;
  const claim = await kvs.get<Partial<LockValue>>(key);
  if (claim !== undefined && isStale(claim)) await kvs.delete(key);
  return false;
}

/**
 * An expired lock key that the sweeper has not removed still blocks FAIL_IF_EXISTS, so a lock whose
 * expiresAt has passed is deleted. Two callers who both read the same stale lock must not both
 * delete, or the second deletes the lock the first just took. So the delete needs a break claim:
 * a FAIL_IF_EXISTS key named after the stale owner, which only one caller can write. The winner
 * re-reads and deletes only when that same stale owner is still there.
 * Returns true when the lock is gone, so the caller can try to take it at once.
 */
async function breakIfStale(lockKey: string): Promise<boolean> {
  const holder = await kvs.get<Partial<LockValue>>(lockKey);
  if (holder === undefined) return true;
  if (!isStale(holder)) return false;
  if (!(await claimBreak(claimKey(lockKey, holder)))) return false;
  const again = await kvs.get<Partial<LockValue>>(lockKey);
  if (again === undefined) return true;
  if (again.owner !== holder.owner || !isStale(again)) return false;
  await kvs.delete(lockKey);
  return true;
}

async function acquire(lockKey: string, owner: string): Promise<boolean> {
  const start = now();
  for (let attempt = 1; attempt <= LOCK_TRIES; attempt++) {
    if (await tryTake(lockKey, owner)) return true;
    let retryNow: boolean;
    try {
      retryNow = await breakIfStale(lockKey);
    } catch {
      retryNow = false;
    }
    if (retryNow) continue;
    if (attempt === LOCK_TRIES || now() - start >= LOCK_GIVE_UP_MS) break;
    await sleep(LOCK_WAIT_MIN_MS + random() * (LOCK_WAIT_MAX_MS - LOCK_WAIT_MIN_MS));
  }
  return false;
}

/** Delete the lock only while it is still ours; a lock another caller took is left alone. */
async function releaseLock(lockKey: string, owner: string): Promise<void> {
  try {
    const holder = await kvs.get<Partial<LockValue>>(lockKey);
    if (holder?.owner !== owner) return;
    await kvs.delete(lockKey);
  } catch (e) {
    // The 60 s TTL frees the lock anyway; never let a failed delete hide fn's result.
    logWarn('caps', 'lock release failed', { lockKey, error: e instanceof Error ? e.name : 'unknown' });
  }
}

/**
 * Run `fn` while holding `lockKey` (contract C5). LOCK_TRIES tries take about LOCK_GIVE_UP_MS.
 * When the lock still has not come:
 * - with `onBusy`, the call fails closed: it returns `onBusy()` and `fn` never runs. Spend checks
 *   use this, because unlocked checks running in parallel would all pass and overspend the cap.
 * - without it, `fn` runs unlocked, and the contention is logged. Only bookkeeping writes
 *   (record, release, the eval marker) use this, since dropping them would lose counts.
 */
export async function withLock<T>(lockKey: string, fn: () => Promise<T>, onBusy?: () => T): Promise<T> {
  const owner = newId();
  const held = await acquire(lockKey, owner);
  if (!held) {
    logWarn('caps', 'lock contention', { lockKey, action: onBusy ? 'refused' : 'ran unlocked' });
    if (onBusy) return onBusy();
  }
  try {
    return await fn();
  } finally {
    if (held) await releaseLock(lockKey, owner);
  }
}
