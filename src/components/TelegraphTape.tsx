import { useLayoutEffect, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { DecodeResult } from '../core/morse'
import ghostBody from '../assets/icons/ghost-body.png'
import ghostFace from '../assets/icons/ghost-face.svg'
import pumpkinBody from '../assets/icons/pumpkin-body.png'
import { useReducedMotion } from '../hooks/use-reduced-motion'
import type { MatchMediaFn } from '../services/match-media-service'
import { accessibleTapeText, buildTapeModel, tapeCaption } from './telegraph-tape-model'
import type { TapeSymbol } from './telegraph-tape-model'
import './TelegraphTape.css'

export interface TelegraphTapeProps {
  /** Decode results of the finished patterns, oldest first. */
  readonly finishedResults: readonly DecodeResult[]
  /** Symbols entered so far for the letter in progress, like ".-". */
  readonly pendingPattern: string
  /** True in Calm mode: plain marks instead of pumpkins and ghosts. */
  readonly calm: boolean
  /** Can be injected for tests; defaults to window.matchMedia. */
  readonly matchMedia?: MatchMediaFn
}

export const EMPTY_TAPE_HINT = 'Waiting for your first press'
export const INVALID_LABEL = 'Unknown'

// Hidden on screen, still in the accessibility tree.
const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  margin: '-1px',
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
}

function TapeMark({ symbol, calm }: { symbol: TapeSymbol; calm: boolean }) {
  if (calm) {
    return (
      <span className="telegraph-tape__mark" aria-hidden="true" data-testid="tape-symbol" data-symbol={symbol}>
        {symbol === '.' ? '·' : '−'}
      </span>
    )
  }
  return (
    <span
      className="telegraph-tape__symbol"
      aria-hidden="true"
      data-testid="tape-symbol"
      data-symbol={symbol}
    >
      <img
        className="telegraph-tape__layer"
        src={symbol === '.' ? pumpkinBody : ghostBody}
        alt=""
        aria-hidden="true"
      />
      {symbol === '-' ? (
        <img className="telegraph-tape__layer" src={ghostFace} alt="" aria-hidden="true" />
      ) : null}
    </span>
  )
}

function Divider() {
  return <span className="telegraph-tape__divider" aria-hidden="true" data-testid="tape-divider" />
}

export function TelegraphTape({
  finishedResults,
  pendingPattern,
  calm,
  matchMedia,
}: TelegraphTapeProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const reducedMotion = useReducedMotion(matchMedia)
  const model = buildTapeModel(finishedResults, pendingPattern)
  const isEmpty = model.finished.length === 0 && model.pending.length === 0
  const spoken = accessibleTapeText(finishedResults)
  const signature = `${model.finished
    .map((g) => `${g.invalid ? '!' : ''}${g.symbols.join('')}`)
    .join('|')}/${model.pending.join('')}`

  // Jump to the newest symbol. A jump is instant, so it is also the reduced motion behavior.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) {
      el.scrollLeft = el.scrollWidth
    }
  }, [signature])

  const items: ReactNode[] = []
  model.finished.forEach((group, index) => {
    if (index > 0) items.push(<Divider key={`d-${index}`} />)
    const caption = tapeCaption(finishedResults[index])
    items.push(
      <span
        key={`g-${index}`}
        className={
          group.invalid
            ? 'telegraph-tape__group telegraph-tape__group--invalid'
            : 'telegraph-tape__group'
        }
        data-testid="tape-group"
        data-invalid={group.invalid ? 'true' : undefined}
      >
        {caption !== '' ? (
          <span className="telegraph-tape__caption" aria-hidden="true">
            {caption}
          </span>
        ) : null}
        {group.symbols.map((symbol, i) => (
          <TapeMark key={i} symbol={symbol} calm={calm} />
        ))}
        {group.invalid ? (
          <span className="telegraph-tape__invalid-label" data-testid="tape-invalid-label">
            {INVALID_LABEL}
          </span>
        ) : null}
      </span>,
    )
  })
  if (model.pending.length > 0) {
    if (model.finished.length > 0) items.push(<Divider key="d-pending" />)
    items.push(
      <span key="pending" className="telegraph-tape__group" data-testid="tape-pending">
        {model.pending.map((symbol, i) => (
          <TapeMark key={i} symbol={symbol} calm={calm} />
        ))}
      </span>,
    )
  }

  return (
    <div
      ref={scrollRef}
      className="telegraph-tape glass"
      role="region"
      aria-label="Telegraph tape"
      tabIndex={0}
      data-testid="telegraph-tape"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      {isEmpty ? (
        <span className="telegraph-tape__hint" data-testid="tape-hint">
          {EMPTY_TAPE_HINT}
        </span>
      ) : (
        <>
          <span className="telegraph-tape__row">{items}</span>
          {spoken !== '' ? (
            <span style={visuallyHidden} data-testid="tape-accessible-text">
              {spoken}
            </span>
          ) : null}
        </>
      )}
    </div>
  )
}
