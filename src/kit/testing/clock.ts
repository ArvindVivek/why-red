// A controllable clock for the kit's src/internal/clock.ts.
//
//   const clock = installFakeClock('2026-11-29T10:00:00.000Z');
//   clock.advance(5_000);           // move time forward
//   await sleep(200)                // inside kit code: advances the fake time by 200 ms, then
//                                   // yields one macrotask so other pending work can run
//   clock.sleeps                    // every sleep duration requested, in order
//   clock.restore();                // back to the real clock (also done by installFakeClock again)
import { setClockForTests, type Clock } from '../internal/clock';

export interface FakeClock extends Clock {
  advance(ms: number): void;
  set(iso: string): void;
  sleeps: number[];
  randomValue: number;   // what random() returns; default 0.5
  restore(): void;
}

export function createFakeClock(startIso = '2026-11-29T10:00:00.000Z'): FakeClock {
  let current = Date.parse(startIso);
  const clock: FakeClock = {
    sleeps: [],
    randomValue: 0.5,
    now: () => current,
    advance(ms) {
      current += ms;
    },
    set(iso) {
      current = Date.parse(iso);
    },
    async sleep(ms) {
      clock.sleeps.push(ms);
      current += ms;
      await new Promise<void>((resolve) => setImmediate(resolve));
    },
    random: () => clock.randomValue,
    restore() {
      setClockForTests(null);
    },
  };
  return clock;
}

/** Create a fake clock and make the kit use it. */
export function installFakeClock(startIso?: string): FakeClock {
  const clock = createFakeClock(startIso);
  setClockForTests(clock);
  return clock;
}
