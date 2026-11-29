// Spend limits in KVS (contract C5, design section 3). A daily token cap per installation and a
// monthly USD cap, each read-modify-write serialized by the lease lock in ./lock.
// Rule 3: this module never imports src/llm.
import { kvs } from '@forge/kvs';
import { aiIsOn, DAILY_CAP_TTL_DAYS, GLOBAL_CAP_TTL_DAYS, readEnv } from '../config';
import { nextUtcMidnight, now, utcDay, utcMonth } from '../internal/clock';
import type { LimitsInfo, LlmUsage } from '../types';
import { withLock } from './lock';

export { withLock };

interface DailyCap { usedTokens: number; reservedTokens: number; calls: number }
interface GlobalCap { usdMicros: number; calls: number }

// Dollars are stored in whole millionths so repeated additions never drift (contract C5).
const MICROS_PER_USD = 1_000_000;

const DAILY_TTL = { value: DAILY_CAP_TTL_DAYS, unit: 'DAYS' } as const;
const GLOBAL_TTL = { value: GLOBAL_CAP_TTL_DAYS, unit: 'DAYS' } as const;

const dailyKey = (installId: string, ms: number) => `llm:${installId}:${utcDay(ms)}`;
const dailyLockKey = (installId: string) => `llm:${installId}:lock`;
const globalKey = (ms: number) => `llm:global:${utcMonth(ms)}`;
const GLOBAL_LOCK_KEY = 'llm:global:lock';

function toMicros(usd: number): number {
  return Math.round(usd * MICROS_PER_USD);
}

async function readDaily(key: string): Promise<DailyCap> {
  const v = await kvs.get<Partial<DailyCap>>(key);
  return { usedTokens: v?.usedTokens ?? 0, reservedTokens: v?.reservedTokens ?? 0, calls: v?.calls ?? 0 };
}

async function readGlobal(key: string): Promise<GlobalCap> {
  const v = await kvs.get<Partial<GlobalCap>>(key);
  return { usdMicros: v?.usdMicros ?? 0, calls: v?.calls ?? 0 };
}

/**
 * Allow the call when today's used plus reserved tokens plus `estTokens` fit the daily limit and
 * this month's spend is still under the monthly limit; on allow, reserve `estTokens`.
 * Fails closed: when the lock never comes, the call is refused, because parallel unlocked checks
 * would all pass and together overspend the cap.
 */
export function checkAndReserve(installId: string, estTokens: number): Promise<{ allowed: boolean }> {
  return withLock(dailyLockKey(installId), async () => {
    const at = now();
    const env = readEnv();
    const key = dailyKey(installId, at);
    const daily = await readDaily(key);
    const global = await readGlobal(globalKey(at));
    const fitsDaily = daily.usedTokens + daily.reservedTokens + estTokens <= env.dailyTokensPerInstall;
    // No estimate on the monthly check, so it can overshoot by at most one call (contract C5).
    const underMonthly = global.usdMicros < toMicros(env.monthlyUsdGlobal);
    if (!fitsDaily || !underMonthly) return { allowed: false };
    daily.reservedTokens += estTokens;
    await kvs.set(key, daily, { ttl: DAILY_TTL });
    return { allowed: true };
  }, () => ({ allowed: false }));
}

/**
 * Add a finished call's tokens and cost. Both keys are written in one transact() under both
 * locks (daily first, always in that order), so a crash never leaves them out of step.
 * A cache hit costs nothing and is not recorded.
 */
export async function record(installId: string, usage: LlmUsage): Promise<void> {
  if (usage.cached) return;
  await withLock(dailyLockKey(installId), () =>
    withLock(GLOBAL_LOCK_KEY, async () => {
      const at = now();
      const dKey = dailyKey(installId, at);
      const gKey = globalKey(at);
      const daily = await readDaily(dKey);
      const global = await readGlobal(gKey);
      daily.usedTokens += usage.tokensIn + usage.tokensOut;
      daily.calls += 1;
      global.usdMicros += toMicros(usage.costUsd);
      global.calls += 1;
      await kvs
        .transact()
        .set(dKey, daily, undefined, { ttl: DAILY_TTL })
        .set(gKey, global, undefined, { ttl: GLOBAL_TTL })
        .execute();
    }),
  );
}

/** Give back a reservation after an attempt, success or failure. Never goes below 0. */
export function release(installId: string, estTokens: number): Promise<void> {
  return withLock(dailyLockKey(installId), async () => {
    const key = dailyKey(installId, now());
    const daily = await readDaily(key);
    daily.reservedTokens = Math.max(0, daily.reservedTokens - estTokens);
    await kvs.set(key, daily, { ttl: DAILY_TTL });
  });
}

/** Backs the kit.limits resolver: today's used plus reserved tokens and when they reset. */
export async function readLimits(installId: string): Promise<LimitsInfo> {
  const env = readEnv();
  const at = now();
  const daily = await readDaily(dailyKey(installId, at));
  return {
    aiOn: aiIsOn(env),
    usedTokens: daily.usedTokens + daily.reservedTokens,
    dailyLimit: env.dailyTokensPerInstall,
    resetsAt: new Date(nextUtcMidnight(at)).toISOString(),
  };
}
