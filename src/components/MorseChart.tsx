import { useId } from 'react'
import { matchingCharacters } from '../core/morse'
import type { MatchEntry } from '../core/morse'
import { useReducedMotion } from '../hooks/use-reduced-motion'
import type { MatchMediaFn } from '../services/match-media-service'
import { entryAccessibleLabel } from './morse-chart-labels'
import './MorseChart.css'

export interface MorseChartProps {
  /** Symbols entered so far for the letter in progress, like ".-". */
  readonly pendingPattern: string
  /** True in Calm mode. The chart looks the same; the theme tokens make the marks plain. */
  readonly calm: boolean
  /** Can be injected for tests; defaults to window.matchMedia. */
  readonly matchMedia?: MatchMediaFn
}

const ALL_ENTRIES: readonly MatchEntry[] = matchingCharacters('')

/**
 * Table order is A to Z, then 1 to 9 and 0, then . , ? and then the four special codes.
 * That matches the classic chart: A to M, N to Z, then numbers and punctuation.
 */
const COLUMNS: ReadonlyArray<{ readonly title: string; readonly entries: readonly MatchEntry[] }> = [
  { title: 'A to M', entries: ALL_ENTRIES.slice(0, 13) },
  { title: 'N to Z', entries: ALL_ENTRIES.slice(13, 26) },
  { title: 'Numbers and punctuation', entries: ALL_ENTRIES.slice(26, 39) },
]
const SPECIAL_ENTRIES: readonly MatchEntry[] = ALL_ENTRIES.slice(39)

/** The visible name: the character itself, or the action name for a special code. */
function entryName(entry: MatchEntry): string {
  if (entry.kind === 'character') return entry.character
  // The label is "Name, code in words"; the name is the part before the comma separator.
  return entryAccessibleLabel(entry).replace(/, (dot|dash)( (dot|dash))*$/, '')
}

/** One dot (a small filled circle) or one dash (a rounded bar). */
function ChartSymbol({ symbol }: { symbol: string }) {
  return (
    <span className="morse-chart__symbol" data-testid="chart-symbol" data-symbol={symbol}>
      <span
        className={
          symbol === '.' ? 'morse-chart__mark morse-chart__mark--dot' : 'morse-chart__mark morse-chart__mark--dash'
        }
        data-testid="chart-mark"
        data-symbol={symbol}
      />
    </span>
  )
}

function ChartEntry({ entry, highlighted }: { entry: MatchEntry; highlighted: boolean }) {
  return (
    <li
      className="morse-chart__entry"
      data-testid="chart-entry"
      data-highlighted={highlighted ? 'true' : undefined}
      data-action={entry.kind === 'action' ? entry.action : undefined}
    >
      <span className="morse-chart__sr" data-testid="chart-entry-label">
        {entryAccessibleLabel(entry)}
      </span>
      <span aria-hidden="true" className="morse-chart__visual">
        <span className="morse-chart__name">{entryName(entry)}</span>
        <span className="morse-chart__pattern">
          {[...entry.pattern].map((symbol, i) => (
            <ChartSymbol key={i} symbol={symbol} />
          ))}
        </span>
      </span>
    </li>
  )
}

export function MorseChart({ pendingPattern, calm, matchMedia }: MorseChartProps) {
  const reducedMotion = useReducedMotion(matchMedia)
  const titleId = useId()
  const lit = new Set(matchingCharacters(pendingPattern).map((entry) => entry.pattern))
  const isLit = (entry: MatchEntry): boolean => lit.has(entry.pattern)

  return (
    <section
      className="morse-chart glass"
      aria-labelledby={titleId}
      tabIndex={0}
      data-testid="morse-chart"
      data-calm={calm}
      data-filtering={pendingPattern === '' ? 'false' : 'true'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <div className="morse-chart__header">
        <h2 id={titleId} className="morse-chart__title">
          Morse chart
        </h2>
        {/* What the two marks mean. Screen readers already hear "dot" and "dash" in every entry. */}
        <span className="morse-chart__legend" aria-hidden="true" data-testid="chart-legend">
          <span className="morse-chart__legend-item">
            <span className="morse-chart__mark morse-chart__mark--dot" />
            dot
          </span>
          <span className="morse-chart__legend-item">
            <span className="morse-chart__mark morse-chart__mark--dash" />
            dash
          </span>
        </span>
      </div>
      <div className="morse-chart__columns">
        {COLUMNS.map((column) => (
          <ul key={column.title} className="morse-chart__list">
            {column.entries.map((entry) => (
              <ChartEntry key={entry.pattern} entry={entry} highlighted={isLit(entry)} />
            ))}
          </ul>
        ))}
      </div>
      <ul className="morse-chart__specials">
        {SPECIAL_ENTRIES.map((entry) => (
          <ChartEntry key={entry.pattern} entry={entry} highlighted={isLit(entry)} />
        ))}
      </ul>
    </section>
  )
}
