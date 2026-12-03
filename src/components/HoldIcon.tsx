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
import haloBottom from '../assets/icons/halo-bottom.svg'
import haloDefault from '../assets/icons/halo-default.svg'
import haloMiddle from '../assets/icons/halo-middle.svg'
import haloTop from '../assets/icons/halo-top.svg'
import pumpkinBody from '../assets/icons/pumpkin-body.png'
import pumpkinFaceLit from '../assets/icons/pumpkin-face-lit.svg'
import wingBottom from '../assets/icons/wing-bottom.svg'
import wingMiddle from '../assets/icons/wing-middle.svg'
import wingTop from '../assets/icons/wing-top.svg'
import { now } from '../services/clock'
import {
  cycleLimiterReducer,
  initialCycleLimiterState,
  nextLitAllowedAt,
} from './hold-icon-cycle-limiter'
import { angelFrame, angelFrameBlend, angelPieceOpacity, ringFraction } from './hold-icon-math'
import { ProgressRing } from './ProgressRing'
import './HoldIcon.css'

/** The halo at each of its four positions: above the pumpkin's head, then around its top, middle, and bottom. */
const HALO_ART = {
  default: haloDefault,
  top: haloTop,
  middle: haloMiddle,
  bottom: haloBottom,
} as const

/** The wings in each of their three poses: raised (top), level (middle), and lowered (bottom). */
const WING_ART = {
  top: wingTop,
  middle: wingMiddle,
  bottom: wingBottom,
} as const

type HaloPosition = keyof typeof HALO_ART
type WingPose = keyof typeof WING_ART

interface AngelFrameArt {
  readonly halo: HaloPosition
  readonly wings: WingPose
}

/**
 * The Angel_Piece frames in hold order, one halo file and one wings file each: the halo drops
 * from above the pumpkin's head to its bottom while the wings flap once. Changing the art or
 * the order changes only this table.
 */
const ANGEL_FRAMES: readonly AngelFrameArt[] = [
  { halo: 'default', wings: 'middle' },
  { halo: 'top', wings: 'top' },
  { halo: 'middle', wings: 'middle' },
  { halo: 'bottom', wings: 'bottom' },
]

const HALO_POSITIONS = Object.keys(HALO_ART) as HaloPosition[]
const WING_POSES = Object.keys(WING_ART) as WingPose[]

/** Share of each frame's part of the hold spent fading into the next frame, so the frames never jump. */
const ANGEL_FADE_WIDTH = 0.5

/** Natural pixel size of the PNG files (the ghost PNG is 1 px taller; it is drawn on the same canvas). */
const PNG_NATURAL_PX = 256
/** Rendered icon width: three quarters of the PNG width, never larger than the file. */
const ICON_RENDER_PX = (PNG_NATURAL_PX * 3) / 4
/** Every layer is drawn on this shared square canvas. */
const CANVAS_PX = PNG_NATURAL_PX
/** The one offset used to line the face layers up with the body layers. */
const FACE_OFFSET = { x: 0, y: 0 } as const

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

interface AngelArtImageProps {
  readonly testId: string
  readonly href: string
  readonly opacity: number
  readonly onFail: (name: LayerName) => void
}

/**
 * One halo or wings file. Every file is always in the page, so each one has loaded before its
 * frame comes up. Only the files of the current frames are above opacity 0.
 */
function AngelArtImage({ testId, href, opacity, onFail }: AngelArtImageProps) {
  return (
    <image
      data-testid={testId}
      className="hold-icon__frame"
      href={href}
      x={0}
      y={0}
      width={CANVAS_PX}
      height={CANVAS_PX}
      style={{ opacity }}
      onError={() => onFail('angel piece')}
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
  // While the ghost shows, the halo stays at the bottom as it fades out, even after the release.
  const lastAngelFrame = ANGEL_FRAMES.length - 1
  const angelFrameIndex = showGhost ? lastAngelFrame : angelFrame(holdProgress, ANGEL_FRAMES.length)
  const blend = showGhost
    ? { from: lastAngelFrame, to: lastAngelFrame, mix: 0 }
    : angelFrameBlend(holdProgress, ANGEL_FRAMES.length, ANGEL_FADE_WIDTH)
  const fadingOut = ANGEL_FRAMES[blend.from]
  const fadingIn = ANGEL_FRAMES[blend.to]
  /** One file's opacity: its share of the frame fading out plus its share of the frame fading in. */
  const artOpacity = (part: 'halo' | 'wings', key: string): number =>
    Math.min(1, (fadingOut[part] === key ? 1 - blend.mix : 0) + (fadingIn[part] === key ? blend.mix : 0))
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
      data-angel-frame={angelFrameIndex}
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
                className={`hold-icon__angel${angelOpacityTarget === 1 ? ' hold-icon__angel--shown' : ''}`}
                style={{ opacity: angelOpacityTarget }}
              >
                {failed.has('angel piece') ? (
                  // PLACEHOLDER(design): drawn in place of the halo and wings when one of their files fails to load
                  <ellipse
                    data-testid="angel-piece-placeholder"
                    className="hold-icon__placeholder"
                    cx={128}
                    cy={32}
                    rx={56}
                    ry={14}
                  />
                ) : (
                  <>
                    {/* The halo first, then the wings, so raised wings show over the wide halo. */}
                    {HALO_POSITIONS.map((position) => (
                      <AngelArtImage
                        key={position}
                        testId={`halo-${position}`}
                        href={HALO_ART[position]}
                        opacity={artOpacity('halo', position)}
                        onFail={onFail}
                      />
                    ))}
                    {WING_POSES.map((pose) => (
                      <AngelArtImage
                        key={pose}
                        testId={`wings-${pose}`}
                        href={WING_ART[pose]}
                        opacity={artOpacity('wings', pose)}
                        onFail={onFail}
                      />
                    ))}
                  </>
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
