import { ringFraction } from './hold-icon-math'

export interface ProgressRingProps {
  /** Hold progress from the core; clamped to 0..1 for display. */
  readonly holdProgress: number
  /** Halloween mode uses --glow; Calm mode uses --accent. */
  readonly calm: boolean
}

const RADIUS = 45
const STROKE_WIDTH = 6
const TRACK_OPACITY = 0.25

/**
 * Ring that fills clockwise from the top. pathLength is 1, so the dash offset
 * is simply 1 minus the filled fraction. The offset is set on every render and
 * is never animated with a CSS transition.
 */
export function ProgressRing({ holdProgress, calm }: ProgressRingProps) {
  const fraction = ringFraction(holdProgress)
  const color = calm ? 'var(--accent)' : 'var(--glow)'

  return (
    <svg
      viewBox="0 0 100 100"
      width="100%"
      height="100%"
      aria-hidden="true"
      focusable="false"
      data-testid="progress-ring"
      data-fraction={fraction}
    >
      <circle
        data-testid="progress-ring-track"
        cx={50}
        cy={50}
        r={RADIUS}
        fill="none"
        strokeWidth={STROKE_WIDTH}
        style={{ stroke: color, opacity: TRACK_OPACITY }}
      />
      <circle
        data-testid="progress-ring-fill"
        cx={50}
        cy={50}
        r={RADIUS}
        fill="none"
        strokeWidth={STROKE_WIDTH}
        strokeLinecap="butt"
        pathLength={1}
        // A full ring is drawn solid, so no hairline seam shows at the top where the dash would meet itself.
        strokeDasharray={fraction >= 1 ? undefined : 1}
        strokeDashoffset={1 - fraction}
        transform="rotate(-90 50 50)"
        // An empty ring hides the fill, so no sliver shows at the top while nothing is held.
        style={{ stroke: color, transition: 'none', visibility: fraction > 0 ? 'visible' : 'hidden' }}
      />
    </svg>
  )
}
