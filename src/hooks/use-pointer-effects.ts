import { useEffect } from 'react'
import { magneticOffset, relativePosition } from './pointer-math'

export interface PointerEffectsOptions {
  /** Pointer-following glow on every `.glass` card. */
  readonly spotlight: boolean
  /** Pull toward the pointer (up to 8 px) on every `[data-magnetic]` element. */
  readonly magnetic: boolean
}

const MAGNETIC_VARS = ['--mag-x', '--mag-y'] as const

function resetMagnetic(): void {
  for (const element of document.querySelectorAll<HTMLElement>('[data-magnetic]')) {
    for (const name of MAGNETIC_VARS) element.style.removeProperty(name)
  }
}

/**
 * Pointer effects that only change CSS custom properties:
 * `--mx` and `--my` on glass cards, `--mag-x` and `--mag-y` on magnetic elements.
 * Touch pointers are ignored. Nothing here changes any behavior of the app.
 */
export function usePointerEffects({ spotlight, magnetic }: PointerEffectsOptions): void {
  useEffect(() => {
    if (!spotlight && !magnetic) return undefined

    const onMove = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return
      const pointer = { x: event.clientX, y: event.clientY }
      if (spotlight) {
        for (const card of document.querySelectorAll<HTMLElement>('.glass')) {
          const position = relativePosition(pointer, card.getBoundingClientRect())
          card.style.setProperty('--mx', `${position.x}px`)
          card.style.setProperty('--my', `${position.y}px`)
        }
      }
      if (magnetic) {
        for (const element of document.querySelectorAll<HTMLElement>('[data-magnetic]')) {
          const offset = magneticOffset(pointer, element.getBoundingClientRect())
          element.style.setProperty('--mag-x', `${offset.x.toFixed(2)}px`)
          element.style.setProperty('--mag-y', `${offset.y.toFixed(2)}px`)
        }
      }
    }

    const onLeave = (): void => {
      if (magnetic) resetMagnetic()
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      resetMagnetic()
    }
  }, [spotlight, magnetic])
}
