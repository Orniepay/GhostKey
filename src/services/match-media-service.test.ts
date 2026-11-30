import { describe, expect, it } from 'vitest'
import { createFakeMatchMedia } from '../test-support/fakes'
import { subscribeReducedMotion } from './match-media-service'

describe('subscribeReducedMotion', () => {
  it('reports the current value and asks for the reduced-motion query', () => {
    const fake = createFakeMatchMedia(true)
    const seen: boolean[] = []
    subscribeReducedMotion(fake.matchMedia, (v) => seen.push(v))
    expect(seen).toEqual([true])
    expect(fake.queries).toEqual(['(prefers-reduced-motion: reduce)'])
  })

  it('reports later changes', () => {
    const fake = createFakeMatchMedia(false)
    const seen: boolean[] = []
    subscribeReducedMotion(fake.matchMedia, (v) => seen.push(v))
    fake.setMatches(true)
    fake.setMatches(false)
    expect(seen).toEqual([false, true, false])
  })

  it('stops reporting after unsubscribe', () => {
    const fake = createFakeMatchMedia(false)
    const seen: boolean[] = []
    const unsubscribe = subscribeReducedMotion(fake.matchMedia, (v) => seen.push(v))
    expect(fake.listenerCount).toBe(1)
    unsubscribe()
    unsubscribe()
    fake.setMatches(true)
    expect(fake.listenerCount).toBe(0)
    expect(seen).toEqual([false])
  })

  it('reports false and does not throw without matchMedia', () => {
    const seen: boolean[] = []
    const unsubscribe = subscribeReducedMotion(undefined, (v) => seen.push(v))
    expect(seen).toEqual([false])
    expect(() => unsubscribe()).not.toThrow()
  })

  it('reports false when matchMedia throws', () => {
    const seen: boolean[] = []
    expect(() =>
      subscribeReducedMotion(
        () => {
          throw new Error('broken')
        },
        (v) => seen.push(v),
      ),
    ).not.toThrow()
    expect(seen).toEqual([false])
  })
})
