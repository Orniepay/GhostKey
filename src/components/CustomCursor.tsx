import { useEffect, useRef, useState } from 'react'
import { easeToward, isSettled, type Point } from '../hooks/pointer-math'
import type { MatchMediaFn } from '../services/match-media-service'
import './CustomCursor.css'

export interface CustomCursorProps {
  /** Calm mode shows no custom cursor. */
  readonly calm: boolean
  /** Reduced motion shows no custom cursor. */
  readonly reducedMotion: boolean
  /** Can be injected for tests; defaults to window.matchMedia. */
  readonly matchMedia?: MatchMediaFn
}

/** Mouse and pen users only. Touch screens have no hover. */
export const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)'

/** The ring closes this fraction of the gap to the pointer on every frame. */
const RING_EASE = 0.16
/** Things the ring grows over. */
const GROW_SELECTOR = 'button, a[href], input, label, select, [role="button"], .morse-chart__entry'

function hasFinePointer(matchMedia: MatchMediaFn | undefined): boolean {
  const query = matchMedia ?? (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? (q: string) => window.matchMedia(q)
    : undefined)
  if (query === undefined) return false
  try {
    return query(FINE_POINTER_QUERY).matches === true
  } catch {
    return false
  }
}

/**
 * A small glowing dot with a trailing ring. The native cursor stays visible and usable.
 * It only appears for fine pointers, outside Calm mode, and when motion is allowed.
 */
export function CustomCursor({ calm, reducedMotion, matchMedia }: CustomCursorProps) {
  const [finePointer] = useState(() => hasFinePointer(matchMedia))
  const enabled = finePointer && !calm && !reducedMotion
  const dotRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!enabled) return undefined
    const dot = dotRef.current
    const ring = ringRef.current
    if (dot === null || ring === null) return undefined

    let target: Point = { x: 0, y: 0 }
    let ringPoint: Point = { x: 0, y: 0 }
    let frame = 0
    let seen = false

    const draw = (): void => {
      frame = 0
      ringPoint = easeToward(ringPoint, target, RING_EASE)
      ring.style.transform = `translate3d(${ringPoint.x}px, ${ringPoint.y}px, 0)`
      if (!isSettled(ringPoint, target)) frame = window.requestAnimationFrame(draw)
    }

    const onMove = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return
      target = { x: event.clientX, y: event.clientY }
      dot.style.transform = `translate3d(${target.x}px, ${target.y}px, 0)`
      if (!seen) {
        seen = true
        ringPoint = target
        dot.dataset.visible = 'true'
        ring.dataset.visible = 'true'
      }
      const element = event.target instanceof Element ? event.target : null
      const grow = element?.closest(GROW_SELECTOR) != null
      ring.dataset.grow = grow ? 'true' : 'false'
      dot.dataset.grow = grow ? 'true' : 'false'
      if (frame === 0) frame = window.requestAnimationFrame(draw)
    }
    const onDown = (): void => {
      ring.dataset.down = 'true'
    }
    const onUp = (): void => {
      ring.dataset.down = 'false'
    }
    const onLeave = (): void => {
      dot.dataset.visible = 'false'
      ring.dataset.visible = 'false'
      seen = false
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      if (frame !== 0) window.cancelAnimationFrame(frame)
    }
  }, [enabled])

  if (!enabled) return null
  return (
    <div className="custom-cursor" aria-hidden="true" data-testid="custom-cursor">
      <div ref={ringRef} className="custom-cursor__ring" data-visible="false" data-grow="false" data-down="false">
        <span className="custom-cursor__ring-shape" />
      </div>
      <div ref={dotRef} className="custom-cursor__dot" data-visible="false" data-grow="false">
        <span className="custom-cursor__dot-shape" />
      </div>
    </div>
  )
}
