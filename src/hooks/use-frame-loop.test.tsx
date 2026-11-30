import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import { createFakeClock } from '../test-support/fakes'
import { pendingPattern } from '../test-support/main-screen-arbitraries'
import { shouldRequestFrame, useFrameLoop } from './use-frame-loop'

interface FakeRaf {
  pending: () => number
  runFrame: () => void
  cancelled: number[]
}

function installFakeRaf(): FakeRaf {
  let nextId = 1
  const callbacks = new Map<number, FrameRequestCallback>()
  const cancelled: number[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
    const id = nextId++
    callbacks.set(id, cb)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    cancelled.push(id)
    callbacks.delete(id)
  })
  return {
    pending: () => callbacks.size,
    cancelled,
    runFrame: () => {
      const entries = [...callbacks.entries()]
      callbacks.clear()
      for (const [, cb] of entries) cb(0)
    },
  }
}

describe('shouldRequestFrame', () => {
  it('is true only for a non-empty pattern or a held count above zero', () => {
    expect(shouldRequestFrame('', 0)).toBe(false)
    expect(shouldRequestFrame('.', 0)).toBe(true)
    expect(shouldRequestFrame('', 1)).toBe(true)
    expect(shouldRequestFrame('-.', 2)).toBe(true)
  })
})

describe('useFrameLoop', () => {
  let raf: FakeRaf

  beforeEach(() => {
    raf = installFakeRaf()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends one onFrame per frame with the clock value while active', () => {
    const clock = createFakeClock(100)
    const onFrame = vi.fn()
    renderHook(() => useFrameLoop(true, onFrame, clock))

    expect(raf.pending()).toBe(1)
    raf.runFrame()
    expect(onFrame).toHaveBeenCalledTimes(1)
    expect(onFrame).toHaveBeenLastCalledWith(100)

    clock.advance(16)
    raf.runFrame()
    expect(onFrame).toHaveBeenCalledTimes(2)
    expect(onFrame).toHaveBeenLastCalledWith(116)
    expect(raf.pending()).toBe(1)
  })

  it('requests no frame and sends nothing while idle', () => {
    const onFrame = vi.fn()
    renderHook(() => useFrameLoop(false, onFrame, createFakeClock()))

    expect(raf.pending()).toBe(0)
    raf.runFrame()
    expect(onFrame).not.toHaveBeenCalled()
  })

  it('cancels the pending frame when active becomes false', () => {
    const onFrame = vi.fn()
    const clock = createFakeClock()
    const { rerender } = renderHook(
      ({ active }) => useFrameLoop(active, onFrame, clock),
      { initialProps: { active: true } },
    )
    expect(raf.pending()).toBe(1)

    rerender({ active: false })
    expect(raf.pending()).toBe(0)
    expect(raf.cancelled).toHaveLength(1)
    raf.runFrame()
    expect(onFrame).not.toHaveBeenCalled()
  })

  it('cancels the pending frame on unmount', () => {
    const onFrame = vi.fn()
    const { unmount } = renderHook(() =>
      useFrameLoop(true, onFrame, createFakeClock()),
    )
    expect(raf.pending()).toBe(1)

    unmount()
    expect(raf.pending()).toBe(0)
    expect(raf.cancelled).toHaveLength(1)
    raf.runFrame()
    expect(onFrame).not.toHaveBeenCalled()
  })
})

describe('frame requests track pending-or-held state', () => {
  beforeEach(() => {
    installFakeRaf()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // Feature: main-screen, Property 3: frame requests track pending-or-held state exactly
  // Validates: Requirements 2.3, 2.4
  it('requests a frame iff the pattern is non-empty or a switch is held', () => {
    fc.assert(
      fc.property(pendingPattern, fc.integer({ min: 0, max: 4 }), (pattern, held) => {
        const raf = installFakeRaf()
        const expected = pattern !== '' || held > 0
        expect(shouldRequestFrame(pattern, held)).toBe(expected)

        const { unmount } = renderHook(() =>
          useFrameLoop(shouldRequestFrame(pattern, held), vi.fn(), createFakeClock()),
        )
        expect(raf.pending() > 0).toBe(expected)
        unmount()
        expect(raf.pending()).toBe(0)
      }),
      { numRuns: 100 },
    )
  })
})
