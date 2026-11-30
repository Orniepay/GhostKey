export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** The part of a `MediaQueryList` this service uses. */
export interface MediaQueryListLike {
  readonly matches: boolean
  addEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void
  removeEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void
}

export type MatchMediaFn = (query: string) => MediaQueryListLike

/**
 * Reports the current reduced-motion setting right away, then every change.
 * Returns a function that stops the reports.
 * Without `matchMedia` (or if it fails), reports `false` once and never throws.
 */
export function subscribeReducedMotion(
  matchMedia: MatchMediaFn | undefined | null,
  onChange: (reduced: boolean) => void,
): () => void {
  if (typeof matchMedia !== 'function') {
    onChange(false)
    return () => {}
  }

  let list: MediaQueryListLike
  try {
    list = matchMedia(REDUCED_MOTION_QUERY)
  } catch {
    onChange(false)
    return () => {}
  }

  let active = true
  const listener = (event: { matches: boolean }): void => {
    if (active) onChange(event.matches)
  }

  try {
    list.addEventListener('change', listener)
  } catch {
    // Changes cannot be observed; the current value is still reported.
  }
  onChange(list.matches === true)

  return () => {
    if (!active) return
    active = false
    try {
      list.removeEventListener('change', listener)
    } catch {
      // Nothing to clean up.
    }
  }
}
