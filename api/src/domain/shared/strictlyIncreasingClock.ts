/**
 * A wall clock that never repeats: each reading is `Date.now()`, except when the clock has not advanced past the
 * previous reading, in which case it is one millisecond past it. Declared ONCE for every caller that uses a
 * timestamp as an identity (a key, an owner's token) and so cannot let two readings in one millisecond collide.
 *
 * Each clock keeps its own last reading, per isolate. Two isolates reading in the same millisecond can still collide;
 * a coordinated counter would cost a round-trip on every reading.
 *
 * The bump is a whole millisecond, so a reading survives a round-trip through a millisecond `Date` and a
 * microsecond-precision Postgres `timestamp` unchanged.
 */
export type StrictlyIncreasingClock = () => number;

/** `now` is read at call time (not captured), so fake timers and a stubbed `Date.now` are honoured. */
export function createStrictlyIncreasingClock(now: () => number = () => Date.now()): StrictlyIncreasingClock {
  let last = Number.NEGATIVE_INFINITY;
  return () => {
    last = Math.max(now(), last + 1);
    return last;
  };
}
