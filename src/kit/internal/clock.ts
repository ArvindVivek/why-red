// The kit's only source of time, delays and jitter, so tests can drive them with a fake clock
// (src/testing/clock.ts). Kit code never calls Date.now(), setTimeout or Math.random directly
// for logic that a test needs to control.

export interface Clock {
  now(): number;                    // epoch milliseconds
  sleep(ms: number): Promise<void>;
  random(): number;                 // [0, 1)
}

const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: () => Math.random(),
};

let override: Clock | null = null;

export function now(): number {
  return (override ?? realClock).now();
}

export function sleep(ms: number): Promise<void> {
  return (override ?? realClock).sleep(ms);
}

export function random(): number {
  return (override ?? realClock).random();
}

/** Tests only. Pass null to restore the real clock. */
export function setClockForTests(clock: Clock | null): void {
  override = clock;
}

/** UTC date as yyyy-mm-dd. */
export function utcDay(ms: number = now()): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** UTC month as yyyy-mm. */
export function utcMonth(ms: number = now()): string {
  return new Date(ms).toISOString().slice(0, 7);
}

/** Epoch ms of the next UTC midnight after `ms`. */
export function nextUtcMidnight(ms: number = now()): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}
