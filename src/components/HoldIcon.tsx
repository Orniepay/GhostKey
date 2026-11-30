import {
  Component,
  useEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import type { SwitchMode } from '../core/morse'
import calmDash from '../assets/icons/calm-dash.svg'
import calmDot from '../assets/icons/calm-dot.svg'
import ghostBody from '../assets/icons/ghost-body.png'
import ghostFace from '../assets/icons/ghost-face.svg'
import pumpkinBody from '../assets/icons/pumpkin-body.png'
import pumpkinFaceLit from '../assets/icons/pumpkin-face-lit.svg'
import { now } from '../services/clock'
import {
  cycleLimiterReducer,
  initialCycleLimiterState,
  nextLitAllowedAt,
} from './hold-icon-cycle-limiter'
import { angelPieceOffset, angelPieceOpacity, ringFraction } from './hold-icon-math'
import { ProgressRing } from './ProgressRing'
import './HoldIcon.css'

/** The one place that names the Angel_Piece file. Swapping art changes only this line. */
const ANGEL_PIECE_PATH = new URL('../assets/icons/pumpkin-halo-wings-top.svg', import.meta.url).href

/** Natural pixel size of the PNG files (the ghost PNG is 1 px taller; it is drawn on the same canvas). */
const PNG_NATURAL_PX = 256
/** Rendered icon width. Half of the PNG width at most, so it stays sharp on high-resolution screens. */
const ICON_RENDER_PX = PNG_NATURAL_PX / 2
/** Every layer is drawn on this shared square canvas. */
const CANVAS_PX = PNG_NATURAL_PX
/** The one offset used to line the face layers up with the body layers. */
const FACE_OFFSET = { x: 0, y: 0 } as const
/** Head-to-bottom distance of the pumpkin on the shared canvas, in canvas units. */
const ANGEL_TRAVEL_PX = 160

const FADE_MS = 250
const LIT_FADE_MS = 200

export interface HoldIconProps {
  /** From computeHoldProgress. */
  readonly holdProgress: number
  /** From computeHoldProgress. The ghost shows if and only if this is true. */
  readonly isDash: boolean
  /** How many switches are held. */
  readonly heldCount: number
  readonly mode: SwitchMode
  readonly calmMode: boolean
  readonly reducedMotion: boolean
}

type LayerName =
  | 'pumpkin body'
  | 'pumpkin face'
  | 'ghost body'
  | 'ghost face'
  | 'calm dot'
  | 'calm dash'
  | 'angel piece'

interface LayerImageProps {
  readonly name: LayerName
  readonly href: string
  readonly testId: string
  readonly failed: boolean
  readonly onFail: (name: LayerName) => void
  readonly style?: CSSProperties
}

/** One <image> layer. When it fails to load, one placeholder shape takes its place. */
function LayerImage({ name, href, testId, failed, onFail, style }: LayerImageProps) {
  if (failed) {
    return (
      <rect
        data-testid={`${testId}-placeholder`}
        className="hold-icon__placeholder"
        x={64}
        y={64}
        width={128}
        height={128}
        rx={24}
        style={style}
      />
    )
  }
  return (
    <image
      data-testid={testId}
      href={href}
      x={FACE_OFFSET.x}
      y={FACE_OFFSET.y}
      width={CANVAS_PX}
      height={CANVAS_PX}
      style={style}
      onError={() => onFail(name)}
    />
  )
}

function ordinaryImage(
  name: LayerName,
  href: string,
  testId: string,
  failed: ReadonlySet<LayerName>,
  onFail: (name: LayerName) => void,
  style?: CSSProperties,
): ReactNode {
  return (
    <LayerImage
      name={name}
      href={href}
      testId={testId}
      failed={failed.has(name)}
      onFail={onFail}
      style={style}
    />
  )
}

function HoldIconView({
  holdProgress,
  isDash,
  heldCount,
  mode,
  calmMode,
  reducedMotion,
}: HoldIconProps) {
  const [limiter, dispatch] = useReducer(cycleLimiterReducer, initialCycleLimiterState)
  const [clockMs, setClockMs] = useState(0)
  const [failed, setFailed] = useState<ReadonlySet<LayerName>>(() => new Set())
  const lastDash = useRef(false)

  const held = heldCount > 0
  const oneSwitch = mode === 'one-switch'
  const halloween = !calmMode

  // Remember whether the press was a dash, so a release can start the Ghost_Glow.
  useEffect(() => {
    if (held) lastDash.current = isDash
  }, [held, isDash])

  // Press and release go to the limiter with the Clock value of that moment.
  useEffect(() => {
    if (held) dispatch({ type: 'press', at: now() })
    else dispatch({ type: 'release', at: now(), wasDash: lastDash.current })
  }, [held])

  // Wake up when a merged light-up may show, or when the Ghost_Glow ends.
  const glowPending = limiter.glowUntil !== null && clockMs < limiter.glowUntil
  useEffect(() => {
    let at: number | null = null
    if (limiter.pressed && limiter.pendingLit) at = nextLitAllowedAt(limiter, now()) ?? now()
    else if (glowPending) at = limiter.glowUntil
    if (at === null) return undefined
    const id = setTimeout(
      () => {
        const t = now()
        setClockMs(t)
        dispatch({ type: 'tick', at: t })
      },
      Math.max(0, at - now()),
    )
    return () => clearTimeout(id)
  }, [limiter, glowPending])

  const onFail = (name: LayerName) => {
    setFailed((previous) => new Set(previous).add(name))
  }

  const motionOff = reducedMotion || calmMode
  const fadeMs = motionOff ? 0 : FADE_MS
  const litFadeMs = motionOff ? 0 : LIT_FADE_MS

  const glowActive = glowPending && !held
  const showGhost = isDash || glowActive
  const litOn = held && limiter.lit

  const angelOpacityTarget = angelPieceOpacity(holdProgress, {
    held: held && oneSwitch,
    halloween,
    reducedMotion,
  })
  const angelOffset = angelPieceOffset(holdProgress)
  const showAngel = oneSwitch && halloween && !reducedMotion

  const style = {
    '--hold-fade-ms': `${fadeMs}ms`,
    '--hold-lit-fade-ms': `${litFadeMs}ms`,
    '--hold-icon-size': `${ICON_RENDER_PX}px`,
  } as CSSProperties

  const failedLabels = [...failed].filter((n) => n !== 'angel piece')

  const markHref = isDash ? calmDash : calmDot
  const markName: LayerName = isDash ? 'calm dash' : 'calm dot'

  return (
    <div
      className="hold-icon"
      data-testid="hold-icon"
      data-progress={ringFraction(holdProgress)}
      data-angel-offset={angelOffset}
      data-angel-opacity={angelOpacityTarget}
      data-icon={isDash ? 'ghost' : 'pumpkin'}
      data-held={held}
      data-fade-ms={fadeMs}
      data-lit-fade-ms={litFadeMs}
      style={style}
    >
      {oneSwitch ? (
        <div className="hold-icon__ring">
          <ProgressRing holdProgress={held ? holdProgress : 0} calm={calmMode} />
        </div>
      ) : null}

      <div className="hold-icon__art">
        {calmMode ? (
          failed.has(markName) ? (
            <span
              className="hold-icon__mark hold-icon__mark--placeholder"
              data-testid="calm-mark-placeholder"
            />
          ) : (
            <span
              className="hold-icon__mark"
              data-testid="calm-mark"
              data-mark={isDash ? 'dash' : 'dot'}
              style={{ '--mark-url': `url("${markHref}")` } as CSSProperties}
            >
              <img
                alt=""
                src={markHref}
                className="hold-icon__mark-probe"
                onError={() => onFail(markName)}
              />
            </span>
          )
        ) : (
          <svg
            viewBox={`0 0 ${CANVAS_PX} ${CANVAS_PX}`}
            width={ICON_RENDER_PX}
            height={ICON_RENDER_PX}
            aria-hidden="true"
            focusable="false"
            data-testid="hold-icon-canvas"
          >
            <g
              className="hold-icon__layer hold-icon__pumpkin"
              data-testid="pumpkin-layer"
              style={{ opacity: showGhost ? 0 : 1 }}
            >
              {ordinaryImage('pumpkin body', pumpkinBody, 'pumpkin-body', failed, onFail)}
              <g
                className="hold-icon__layer hold-icon__lit"
                data-testid="pumpkin-face-lit-layer"
                style={{ opacity: litOn ? 1 : 0 }}
              >
                {ordinaryImage('pumpkin face', pumpkinFaceLit, 'pumpkin-face-lit', failed, onFail)}
              </g>
              <g
                className="hold-icon__layer hold-icon__lit hold-icon__glow"
                data-testid="lit-glow"
                style={{ opacity: litOn ? 1 : 0 }}
              >
                {ordinaryImage('pumpkin face', pumpkinFaceLit, 'pumpkin-face-glow', failed, onFail)}
              </g>
            </g>

            <g
              className="hold-icon__layer hold-icon__ghost"
              data-testid="ghost-layer"
              style={{ opacity: showGhost ? 1 : 0 }}
            >
              <g
                className="hold-icon__layer hold-icon__glow"
                data-testid="ghost-glow"
                style={{ opacity: showGhost ? 1 : 0 }}
              >
                {ordinaryImage('ghost body', ghostBody, 'ghost-body-glow', failed, onFail)}
              </g>
              {ordinaryImage('ghost body', ghostBody, 'ghost-body', failed, onFail)}
              {ordinaryImage('ghost face', ghostFace, 'ghost-face', failed, onFail)}
            </g>

            {showAngel ? (
              <g
                aria-hidden="true"
                data-testid="angel-piece"
                className={`hold-icon__angel ${held ? 'hold-icon__angel--held' : 'hold-icon__angel--idle'}`}
                style={{
                  transform: `translateY(${angelOffset * ANGEL_TRAVEL_PX}px)`,
                  opacity: angelOpacityTarget,
                }}
              >
                {failed.has('angel piece') ? (
                  // PLACEHOLDER(design): replace with pumpkin-halo-wings-top.svg
                  <ellipse
                    data-testid="angel-piece-placeholder"
                    className="hold-icon__placeholder"
                    cx={128}
                    cy={32}
                    rx={56}
                    ry={14}
                  />
                ) : (
                  <image
                    data-testid="angel-piece-image"
                    href={ANGEL_PIECE_PATH}
                    x={0}
                    y={0}
                    width={CANVAS_PX}
                    height={CANVAS_PX}
                    onError={() => onFail('angel piece')}
                  />
                )}
              </g>
            ) : null}
          </svg>
        )}
      </div>

      {failedLabels.length > 0 ? (
        <span className="hold-icon__label" data-testid="hold-icon-missing">
          Missing icon: {failedLabels.join(', ')}
        </span>
      ) : null}
    </div>
  )
}

interface BoundaryState {
  readonly failed: boolean
}

/**
 * Shows a plain fallback for the whole icon if rendering throws.
 * React has no hook for this, so it is the one class component in the app.
 */
export class HoldIconBoundary extends Component<{ readonly children: ReactNode }, BoundaryState> {
  state: BoundaryState = { failed: false }

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true }
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="hold-icon hold-icon--fallback" data-testid="hold-icon-fallback">
          Hold icon unavailable
        </div>
      )
    }
    return this.props.children
  }
}

export function HoldIcon(props: HoldIconProps) {
  return (
    <HoldIconBoundary>
      <HoldIconView {...props} />
    </HoldIconBoundary>
  )
}
