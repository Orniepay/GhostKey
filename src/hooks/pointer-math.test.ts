import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  MAGNETIC_MAX_PX,
  MAGNETIC_REACH_PX,
  easeToward,
  isSettled,
  magneticOffset,
  relativePosition,
  type Box,
} from './pointer-math'

const box: Box = { left: 100, top: 100, width: 200, height: 60 }

const coordinate = fc.integer({ min: -2000, max: 2000 })
const anyBox = fc.record({
  left: coordinate,
  top: coordinate,
  width: fc.integer({ min: 1, max: 600 }),
  height: fc.integer({ min: 1, max: 300 }),
})

describe('magneticOffset', () => {
  it('is zero when the pointer is far away', () => {
    expect(magneticOffset({ x: 2000, y: 2000 }, box)).toEqual({ x: 0, y: 0 })
  })

  it('pulls toward the pointer', () => {
    const offset = magneticOffset({ x: 320, y: 130 }, box)
    expect(offset.x).toBeGreaterThan(0)
  })

  it('is zero with the pointer at the exact center', () => {
    expect(magneticOffset({ x: 200, y: 130 }, box)).toEqual({ x: 0, y: 0 })
  })

  // Validates: the magnetic pull never exceeds 8 px
  it('never pulls farther than the maximum', () => {
    fc.assert(
      fc.property(coordinate, coordinate, anyBox, (x, y, b) => {
        const offset = magneticOffset({ x, y }, b)
        expect(Math.hypot(offset.x, offset.y)).toBeLessThanOrEqual(MAGNETIC_MAX_PX + 1e-9)
      }),
      { numRuns: 200 },
    )
  })

  it('is zero whenever the pointer is beyond the reach', () => {
    fc.assert(
      fc.property(coordinate, coordinate, anyBox, (x, y, b) => {
        const outsideX = Math.max(Math.abs(x - (b.left + b.width / 2)) - b.width / 2, 0)
        const outsideY = Math.max(Math.abs(y - (b.top + b.height / 2)) - b.height / 2, 0)
        fc.pre(Math.hypot(outsideX, outsideY) >= MAGNETIC_REACH_PX)
        expect(magneticOffset({ x, y }, b)).toEqual({ x: 0, y: 0 })
      }),
      { numRuns: 200 },
    )
  })
})

describe('relativePosition', () => {
  it('measures from the top left corner of the box', () => {
    expect(relativePosition({ x: 130, y: 120 }, box)).toEqual({ x: 30, y: 20 })
  })
})

describe('easeToward and isSettled', () => {
  it('moves part of the way and clamps the ease value', () => {
    expect(easeToward({ x: 0, y: 0 }, { x: 10, y: 20 }, 0.5)).toEqual({ x: 5, y: 10 })
    expect(easeToward({ x: 0, y: 0 }, { x: 10, y: 20 }, 3)).toEqual({ x: 10, y: 20 })
    expect(easeToward({ x: 0, y: 0 }, { x: 10, y: 20 }, -1)).toEqual({ x: 0, y: 0 })
  })

  it('settles after repeated steps', () => {
    let current = { x: 0, y: 0 }
    const target = { x: 500, y: -300 }
    for (let i = 0; i < 200; i += 1) current = easeToward(current, target, 0.2)
    expect(isSettled(current, target)).toBe(true)
  })
})
