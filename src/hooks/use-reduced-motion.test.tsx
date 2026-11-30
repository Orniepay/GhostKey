import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createFakeMatchMedia } from '../test-support/fakes'
import { useReducedMotion } from './use-reduced-motion'

describe('useReducedMotion', () => {
  it('returns the initial device setting', () => {
    const fake = createFakeMatchMedia(true)
    const { result } = renderHook(() => useReducedMotion(fake.matchMedia))
    expect(result.current).toBe(true)
    expect(fake.queries[0]).toBe('(prefers-reduced-motion: reduce)')
  })

  it('follows changes to on and off', () => {
    const fake = createFakeMatchMedia(false)
    const { result } = renderHook(() => useReducedMotion(fake.matchMedia))
    expect(result.current).toBe(false)
    act(() => fake.setMatches(true))
    expect(result.current).toBe(true)
    act(() => fake.setMatches(false))
    expect(result.current).toBe(false)
  })

  it('stops listening on unmount', () => {
    const fake = createFakeMatchMedia(false)
    const { unmount } = renderHook(() => useReducedMotion(fake.matchMedia))
    expect(fake.listenerCount).toBe(1)
    unmount()
    expect(fake.listenerCount).toBe(0)
  })

  it('returns false when matchMedia is missing', () => {
    const original = window.matchMedia
    // jsdom has no matchMedia; make sure of it for this test.
    Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true, writable: true })
    try {
      const { result } = renderHook(() => useReducedMotion())
      expect(result.current).toBe(false)
    } finally {
      Object.defineProperty(window, 'matchMedia', { value: original, configurable: true, writable: true })
    }
  })
})
