import { useEffect, useState } from 'react'
import { subscribeReducedMotion, type MatchMediaFn } from '../services/match-media-service'

function defaultMatchMedia(): MatchMediaFn | undefined {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
  return (query) => window.matchMedia(query)
}

function readReducedMotion(matchMedia: MatchMediaFn | undefined): boolean {
  let value = false
  subscribeReducedMotion(matchMedia, (reduced) => {
    value = reduced
  })()
  return value
}

/**
 * Returns true while the device asks for reduced motion.
 * Follows changes without a reload and stops listening on unmount.
 * `matchMedia` can be injected for tests; it defaults to `window.matchMedia` when present.
 */
export function useReducedMotion(matchMedia?: MatchMediaFn): boolean {
  const [reduced, setReduced] = useState<boolean>(() =>
    readReducedMotion(matchMedia ?? defaultMatchMedia()),
  )

  useEffect(() => subscribeReducedMotion(matchMedia ?? defaultMatchMedia(), setReduced), [matchMedia])

  return reduced
}
