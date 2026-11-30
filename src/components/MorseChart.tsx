import { matchingCharacters } from '../core/morse'
import type { MatchEntry } from '../core/morse'
import ghostBody from '../assets/icons/ghost-body.png'
import ghostFace from '../assets/icons/ghost-face.svg'
import pumpkinBody from '../assets/icons/pumpkin-body.png'
import { useReducedMotion } from '../hooks/use-reduced-motion'
import type { MatchMediaFn } from '../services/match-media-service'
import { entryAccessibleLabel } from './morse-chart-labels'
import './MorseChart.css'

export interface MorseChartProps {
  /** Symbols entered so far for the letter in progress, like ".-". */
  readonly pendingPattern: string
  /** True in Calm mode: plain marks only, no icons. */
  readonly calm: boolean
  /** Size of one icon in CSS pixels. Under 16 the chart draws plain marks instead. */
  readonly iconSize?: number
  /** Can be injected for tests; defaults to window.matchMedia. */
  readonly matchMedia?: MatchMediaFn
}

export const MIN_ICON_FACE_PX = 16
export const DEFAULT_CHART_ICON_PX = 28

const ALL_ENTRIES: readonly MatchEntry[] = matchingCharacters('')

function entryName(entry: MatchEntry): string {
  // The label is "Name, code in words"; the name is the part before the comma separator.
  return entryAccessibleLabel(entry).replace(/, (dot|dash)( (dot|dash))*$/, '')
}

function Mark({ symbol }: { symbol: string }) {
  return (
    <span
      className={symbol === '.' ? 'morse-chart__mark morse-chart__mark--dot' : 'morse-chart__mark morse-chart__mark--dash'}
      data-testid="chart-mark"
      data-symbol={symbol}
    />
  )
}

function ChartSymbol({ symbol, showIcon, size }: { symbol: string; showIcon: boolean; size: number }) {
  return (
    <span className="morse-chart__symbol" data-testid="chart-symbol" data-symbol={symbol}>
      {showIcon ? (
        <span className="morse-chart__icon" style={{ width: size, height: size }} data-testid="chart-icon">
          <img
            className="morse-chart__layer"
            src={symbol === '.' ? pumpkinBody : ghostBody}
            alt=""
            aria-hidden="true"
          />
          {symbol === '-' ? (
            <img className="morse-chart__layer" src={ghostFace} alt="" aria-hidden="true" />
          ) : null}
        </span>
      ) : null}
      <Mark symbol={symbol} />
    </span>
  )
}

export function MorseChart({
  pendingPattern,
  calm,
  iconSize = DEFAULT_CHART_ICON_PX,
  matchMedia,
}: MorseChartProps) {
  const reducedMotion = useReducedMotion(matchMedia)
  const lit = new Set(matchingCharacters(pendingPattern).map((entry) => entry.pattern))
  const showIcons = !calm && iconSize >= MIN_ICON_FACE_PX

  return (
    <section
      className="morse-chart"
      aria-label="Morse chart"
      tabIndex={0}
      data-testid="morse-chart"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <ul className="morse-chart__list">
        {ALL_ENTRIES.map((entry) => {
          const highlighted = lit.has(entry.pattern)
          return (
            <li
              key={entry.pattern}
              className="morse-chart__entry"
              data-testid="chart-entry"
              data-highlighted={highlighted ? 'true' : undefined}
            >
              <span className="morse-chart__sr" data-testid="chart-entry-label">
                {entryAccessibleLabel(entry)}
              </span>
              <span aria-hidden="true" className="morse-chart__visual">
                <span className="morse-chart__name">{entryName(entry)}</span>
                <span className="morse-chart__pattern">
                  {[...entry.pattern].map((symbol, i) => (
                    <ChartSymbol key={i} symbol={symbol} showIcon={showIcons} size={iconSize} />
                  ))}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
