import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createMonotonicClock, now } from './clock'

describe('now', () => {
  it('returns a finite number', () => {
    expect(Number.isFinite(now())).toBe(true)
  })
})

describe('createMonotonicClock', () => {
  function clockFrom(readings: number[]) {
    let i = 0
    return createMonotonicClock(() => readings[i++])
  }

  it('returns the previous higher value when the raw reading goes down', () => {
    const clock = clockFrom([100, 50])
    expect(clock.now()).toBe(100)
    expect(clock.now()).toBe(100)
  })

  it('passes equal and increasing readings through', () => {
    const clock = clockFrom([10, 10, 20, 35])
    expect([clock.now(), clock.now(), clock.now(), clock.now()]).toEqual([10, 10, 20, 35])
  })

  it('resumes with new highs after a drop', () => {
    const clock = clockFrom([100, 40, 120])
    expect([clock.now(), clock.now(), clock.now()]).toEqual([100, 100, 120])
  })
})

describe('createMonotonicClock properties', () => {
  // Feature: main-screen, Property 5: Clock readings sent to the core never decrease
  // Validates: Requirements 2.11
  it('never returns a value lower than an earlier one, and returns max(reading, previous high)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e9, max: 1e9 }), { minLength: 1, maxLength: 50 }),
        (readings) => {
          let i = 0
          const clock = createMonotonicClock(() => readings[i++])
          let high = -Infinity
          let previous = -Infinity
          for (const reading of readings) {
            const value = clock.now()
            high = Math.max(high, reading)
            if (value < previous) return false
            if (value !== high) return false
            previous = value
          }
          return true
        },
      ),
      { numRuns: 200 },
    )
  })
})