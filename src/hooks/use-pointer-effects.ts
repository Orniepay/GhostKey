import { useEffect } from 'react'

/** How far a magnetic control follows the pointer, as a share of the pointer's distance from its center. */
export const MAGNET_STRENGTH = 0.18
/** A magnetic control never moves more than this many CSS pixels. */
export const MAGNET_LIMIT_PX = 8

/** Clamps a magnetic offset so a control never drifts far from its place. */
export function magnetOffset(pointerDelta: number): number {
  const offset = pointerDelta * MAGNET_STRENGTH
  return Math.max(-MAGNET_LIMIT_PX, Math.min(MAGNET_LIMIT_PX, Math.round(offset * 10) / 10))
}

/**
 * Pointer effects that only change the look of the page:
 * - the lantern light (.app__lantern) follows the mouse,
 * - a glass surface (.glass) under the mouse gets a soft spotlight,
 * - a control marked data-magnetic leans toward the mouse.
 *
 * Mouse only: touch and pen presses never move anything. Nothing here reads or changes
 * input, message, or settings state. Styles are written straight to the elements, so
 * there are no re-renders and no animation frame loop.
 */
export function usePointerEffects(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined

    let spot: HTMLElement | null = null
    let magnet: HTMLElement | null = null

    function releaseSpot(): void {
      if (spot === null) return
      spot.removeAttribute('data-spot')
      spot = null
    }

    function releaseMagnet(): void {
      if (magnet === null) return
      magnet.style.removeProperty('--magnet-x')
      magnet.style.removeProperty('--magnet-y')
      magnet = null
    }

    function onPointerMove(event: PointerEvent): void {
      if (event.pointerType !== 'mouse') return
      const lantern = document.querySelector<HTMLElement>('.app__lantern')
      if (lantern !== null) {
        lantern.style.setProperty('--lantern-x', `${event.clientX}px`)
        lantern.style.setProperty('--lantern-y', `${event.clientY}px`)
        lantern.setAttribute('data-on', 'true')
      }

      const target = event.target instanceof Element ? event.target : null

      const nextSpot = target?.closest<HTMLElement>('.glass') ?? null
      if (nextSpot !== spot) {
        releaseSpot()
        spot = nextSpot
        spot?.setAttribute('data-spot', 'on')
      }
      if (spot !== null) {
        const box = spot.getBoundingClientRect()
        spot.style.setProperty('--spot-x', `${Math.round(event.clientX - box.left)}px`)
        spot.style.setProperty('--spot-y', `${Math.round(event.clientY - box.top)}px`)
      }

      const nextMagnet = target?.closest<HTMLElement>('[data-magnetic]') ?? null
      if (nextMagnet !== magnet) releaseMagnet()
      magnet = nextMagnet
      if (magnet !== null) {
        const box = magnet.getBoundingClientRect()
        magnet.style.setProperty('--magnet-x', `${magnetOffset(event.clientX - (box.left + box.width / 2))}px`)
        magnet.style.setProperty('--magnet-y', `${magnetOffset(event.clientY - (box.top + box.height / 2))}px`)
      }
    }

    function onPointerLeave(): void {
      document.querySelector<HTMLElement>('.app__lantern')?.removeAttribute('data-on')
      releaseSpot()
      releaseMagnet()
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      document.documentElement.removeEventListener('pointerleave', onPointerLeave)
      onPointerLeave()
    }
  }, [enabled])
}
