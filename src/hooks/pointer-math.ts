/** Pure helpers for the pointer effects (spotlight, magnetic pull, cursor easing). No DOM access here. */

export interface Point {
  readonly x: number
  readonly y: number
}

export interface Box {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/** Largest pull toward the pointer, in CSS pixels. */
export const MAGNETIC_MAX_PX = 8
/** The pull starts when the pointer is this close to the edge of the element. */
export const MAGNETIC_REACH_PX = 90
/** How much of the pointer's distance from the center turns into pull, before the limit. */
const MAGNETIC_STRENGTH = 0.3

/**
 * How far an element should move toward the pointer.
 * Zero when the pointer is farther than `reachPx` from the element, never longer than `maxPx`.
 */
export function magneticOffset(
  pointer: Point,
  box: Box,
  maxPx: number = MAGNETIC_MAX_PX,
  reachPx: number = MAGNETIC_REACH_PX,
): Point {
  const dx = pointer.x - (box.left + box.width / 2)
  const dy = pointer.y - (box.top + box.height / 2)
  const outsideX = Math.max(Math.abs(dx) - box.width / 2, 0)
  const outsideY = Math.max(Math.abs(dy) - box.height / 2, 0)
  const outside = Math.hypot(outsideX, outsideY)
  if (outside >= reachPx || maxPx <= 0) return { x: 0, y: 0 }

  const pull = 1 - outside / reachPx
  const x = dx * MAGNETIC_STRENGTH * pull
  const y = dy * MAGNETIC_STRENGTH * pull
  const length = Math.hypot(x, y)
  if (length <= maxPx) return { x, y }
  const scale = maxPx / length
  return { x: x * scale, y: y * scale }
}

/** The pointer position inside an element, for the spotlight glow. */
export function relativePosition(pointer: Point, box: Box): Point {
  return { x: pointer.x - box.left, y: pointer.y - box.top }
}

/** One easing step: moves `current` a fraction `ease` (0 to 1) of the way to `target`. */
export function easeToward(current: Point, target: Point, ease: number): Point {
  const k = Math.min(Math.max(ease, 0), 1)
  return { x: current.x + (target.x - current.x) * k, y: current.y + (target.y - current.y) * k }
}

/** True once the two points are close enough that further easing is not visible. */
export function isSettled(current: Point, target: Point, thresholdPx = 0.1): boolean {
  return Math.hypot(target.x - current.x, target.y - current.y) < thresholdPx
}
