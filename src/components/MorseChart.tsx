import { matchingCharacters } from '../core/morse'
import type { MatchEntry } from '../core/morse'
import { useReducedMotion } from '../hooks/use-reduced-motion'
import type { MatchMediaFn } from '../services/match-media-service'
import { entryAccessibleLabel } from './morse-chart-labels'
import './MorseChart.css'

export interface MorseChartProps {
  /** Symbols entered so far for the letter in progress, like ".-". */
  readonly pendingPattern: string
  /** True in Calm mode. The chart looks the same in both modes; only the colors change. */
  readonly calm: boolean
  /** Can be injected for tests; defaults to window.matchMedia. */
  readonly matchMedia?: MatchMediaFn
}

const ALL_ENTRIES: readonly MatchEntry[] = matchingCharacters('')
/** Letters A-Z, digits 1-0, and . , ? in table order: 13 rows in 3 columns, like the classic chart. */
const CHARACTER_ENTRIES: readonly MatchEntry[] = ALL_ENTRIES.filter((entry) => entry.kind === 'character')
/** Space, Confirm, Undo, SOS. */
const ACTION_ENTRIES: readonly MatchEntry[] = ALL_ENTRIES.filter((entry) => entry.kind === 'action')

function entryName(entry: MatchEntry): string {
  // The label is "Name, code in words"; the name is the part before the comma separator.
  return entryAccessibleLabel(entry).replace(/, (dot|dash)( (dot|dash))*$/, '')
}

/** What the chart shows as the name: the character itself, or the action name. */
function visibleName(entry: MatchEntry): string {
  return entry.kind === 'character' ? entry.character : entryName(entry)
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

function ChartSymbol({ symbol, typed }: { symbol: string; typed: boolean }) {
  return (
    <span
      className="morse-chart__symbol"
      data-testid="chart-symbol"
      data-symbol={symbol}
      data-typed={typed ? 'true' : undefined}
    >
      <Mark symbol={symbol} />
    </span>
  )
}

interface EntryProps {
  readonly entry: MatchEntry
  readonly highlighted: boolean
  readonly pendingPattern: string
}

function ChartEntry({ entry, highlighted, pendingPattern }: EntryProps) {
  const exact = pendingPattern !== '' && entry.pattern === pendingPattern
  const glyph = entry.kind === 'character' && !/[A-Z0-9]/.test(entry.character)
  return (
    <li
      className={entry.kind === 'action' ? 'morse-chart__entry morse-chart__entry--action' : 'morse-chart__entry'}
      data-testid="chart-entry"
      data-highlighted={highlighted ? 'true' : undefined}
      data-exact={exact ? 'true' : undefined}
    >
      <span className="morse-chart__sr" data-testid="chart-entry-label">
        {entryAccessibleLabel(entry)}
      </span>
      <span aria-hidden="true" className="morse-chart__visual">
        <span className={glyph ? 'morse-chart__name morse-chart__name--glyph' : 'morse-chart__name'}>
          {visibleName(entry)}
        </span>
        <span className="morse-chart__pattern">
          {[...entry.pattern].map((symbol, i) => (
            <ChartSymbol key={i} symbol={symbol} typed={highlighted && i < pendingPattern.length} />
          ))}
        </span>
      </span>
    </li>
  )
}

export function MorseChart({ pendingPattern, calm, matchMedia }: MorseChartProps) {
  const reducedMotion = useReducedMotion(matchMedia)
  const lit = new Set(matchingCharacters(pendingPattern).map((entry) => entry.pattern))

  return (
    <section
      className="morse-chart glass"
      aria-label="Morse chart"
      tabIndex={0}
      data-testid="morse-chart"
      data-calm={calm ? 'true' : 'false'}
      data-filtering={pendingPattern !== '' ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <div className="morse-chart__header" aria-hidden="true">
        <span className="morse-chart__title">Morse chart</span>
        <span className="morse-chart__legend">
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
      <ul className="morse-chart__list morse-chart__list--characters">
        {CHARACTER_ENTRIES.map((entry) => (
          <ChartEntry
            key={entry.pattern}
            entry={entry}
            highlighted={lit.has(entry.pattern)}
            pendingPattern={pendingPattern}
          />
        ))}
      </ul>
      <ul className="morse-chart__list morse-chart__list--actions">
        {ACTION_ENTRIES.map((entry) => (
          <ChartEntry
            key={entry.pattern}
            entry={entry}
            highlighted={lit.has(entry.pattern)}
            pendingPattern={pendingPattern}
          />
        ))}
      </ul>
    </section>
  )
}
