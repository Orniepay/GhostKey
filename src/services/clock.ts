/** Reads the browser's high-resolution clock, in milliseconds. */
export function now(): number {
  return performance.now()
}

/**
 * Wraps a raw reader so the values it returns never decrease.
 * A lower raw reading returns the highest value seen so far.
 */
export function createMonotonicClock(readRaw: () => number): { now: () => number } {
  let highest = -Infinity
  return {
    now(): number {
      const reading = readRaw()
      highest = Math.max(highest, reading)
      return highest
    },
  }
}
