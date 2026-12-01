import { readFileSync } from 'node:fs'
import { render, screen, within } from '@testing-library/react'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { matchingCharacters } from '../core/morse'
import { createFakeMatchMedia } from '../test-support/fakes'
import { pendingPattern } from '../test-support/main-screen-arbitraries'
import { MorseChart } from './MorseChart'
import { entryAccessibleLabel } from './morse-chart-labels'

function renderChart(pending = '', calm = false, reduced = false) {
  const fake = createFakeMatchMedia(reduced)
  return render(<MorseChart pendingPattern={pending} calm={calm} matchMedia={fake.matchMedia} />)
}

function litLabels(): string[] {
  return screen
    .getAllByTestId('chart-entry')
    .filter((el) => el.getAttribute('data-highlighted') === 'true')
    .map((el) => within(el).getByTestId('chart-entry-label').textContent ?? '')
}

describe('MorseChart', () => {
  it('shows 43 list items with accessible labels from entryAccessibleLabel', () => {
    renderChart()
    expect(screen.getAllByRole('listitem')).toHaveLength(43)
    const labels = screen.getAllByTestId('chart-entry-label').map((el) => el.textContent)
    expect(labels).toEqual(matchingCharacters('').map(entryAccessibleLabel))
    expect(labels).toContain('A, dot dash')
  })

  it('shows all four action names exactly', () => {
    renderChart()
    for (const name of ['Space', 'Confirm', 'Undo', 'SOS']) {
      expect(screen.getByText(name)).toBeTruthy()
    }
  })

  it('draws exactly one mark for every symbol, with no pictures, in Halloween mode', () => {
    renderChart()
    const symbols = screen.getAllByTestId('chart-symbol')
    const total = matchingCharacters('').reduce((n, e) => n + e.pattern.length, 0)
    expect(symbols).toHaveLength(total)
    for (const s of symbols) {
      const marks = within(s).getAllByTestId('chart-mark')
      expect(marks).toHaveLength(1)
      expect(marks[0].getAttribute('data-symbol')).toBe(s.getAttribute('data-symbol'))
    }
    expect(document.querySelector('img')).toBeNull()
  })

  it('draws the same plain marks in Calm mode', () => {
    renderChart('', true)
    expect(document.querySelector('img')).toBeNull()
    const total = matchingCharacters('').reduce((n, e) => n + e.pattern.length, 0)
    expect(screen.getAllByTestId('chart-mark')).toHaveLength(total)
  })

  it('lays the characters out as the classic chart: 39 in one list, then the 4 special codes', () => {
    renderChart()
    const lists = screen.getAllByRole('list')
    expect(lists).toHaveLength(2)
    expect(within(lists[0]).getAllByRole('listitem')).toHaveLength(39)
    expect(within(lists[1]).getAllByRole('listitem')).toHaveLength(4)
    const css = readFileSync('src/components/MorseChart.css', 'utf8')
    expect(css).toMatch(/\.morse-chart__list--characters\s*\{[^}]*grid-template-rows:\s*repeat\(13,/)
    expect(css).toMatch(/\.morse-chart__list--characters\s*\{[^}]*grid-auto-flow:\s*column/)
  })

  it('marks the entry that matches the pending pattern exactly, and the symbols already pressed', () => {
    renderChart('.-')
    const exact = screen.getAllByTestId('chart-entry').filter((el) => el.getAttribute('data-exact') === 'true')
    expect(exact.map((el) => within(el).getByTestId('chart-entry-label').textContent)).toEqual(['A, dot dash'])
    const l = screen
      .getAllByTestId('chart-entry')
      .find((el) => within(el).getByTestId('chart-entry-label').textContent === 'L, dot dash dot dot')
    const typed = within(l as HTMLElement)
      .getAllByTestId('chart-symbol')
      .map((el) => el.getAttribute('data-typed') === 'true')
    expect(typed).toEqual([true, true, false, false])
  })

  it('marks nothing as exact or pressed while the pending pattern is empty', () => {
    renderChart('')
    expect(document.querySelector('[data-exact]')).toBeNull()
    expect(document.querySelector('[data-typed]')).toBeNull()
    expect(screen.getByTestId('morse-chart').getAttribute('data-filtering')).toBe('false')
  })

  it('highlights every entry while the pending pattern is empty', () => {
    renderChart('')
    expect(litLabels()).toHaveLength(43)
  })

  it('highlights exactly the matching entries, and dims the rest while a letter is in progress', () => {
    renderChart('.-')
    expect(litLabels()).toEqual(matchingCharacters('.-').map(entryAccessibleLabel))
    expect(litLabels()).toHaveLength(9) // A R W L P J 1 period, and the confirm code
    expect(screen.getByTestId('morse-chart').getAttribute('data-filtering')).toBe('true')
    const css = readFileSync('src/components/MorseChart.css', 'utf8')
    expect(css).toMatch(
      /\[data-filtering='true'\] \.morse-chart__entry:not\(\[data-highlighted='true'\]\)\s*\{[^}]*opacity:\s*0?\.\d+/,
    )
    expect(css).toMatch(/\[data-filtering='true'\] \.morse-chart__entry\[data-highlighted='true'\]\s*\{[^}]*background:/)
  })

  it('highlights nothing but keeps all 43 entries when nothing matches', () => {
    renderChart('------')
    expect(litLabels()).toHaveLength(0)
    expect(screen.getAllByRole('listitem')).toHaveLength(43)
  })

  it('uses only CSS variables for colors', () => {
    const css = readFileSync('src/components/MorseChart.css', 'utf8')
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
  })

  it('has no transition with reduced motion and a slow one without', () => {
    const css = readFileSync('src/components/MorseChart.css', 'utf8')
    expect(css).toMatch(/\[data-reduced-motion='false'\][^{]*\{[^}]*transition:\s*color 200ms/)
    expect(css).toMatch(/\.morse-chart__entry\s*\{[^}]*transition:\s*none/)
    renderChart('', false, true)
    expect(screen.getByTestId('morse-chart').getAttribute('data-reduced-motion')).toBe('true')
  })
})

// Feature: main-screen, Property 15: The Morse chart's highlighted set always equals matchingCharacters(pendingPattern)
// Validates: Requirements 10.5, 10.6, 10.12, 10.13
describe('Property 15: highlighted set equals matchingCharacters(pendingPattern)', () => {
  function litFor(pattern: string): string[] {
    const { unmount } = renderChart(pattern)
    const lit = litLabels()
    unmount()
    return lit
  }

  it('lights exactly the matching entries, including empty and no-match patterns', () => {
    fc.assert(
      fc.property(pendingPattern, (pattern) => {
        const lit = litFor(pattern)
        expect(lit).toEqual(matchingCharacters(pattern).map(entryAccessibleLabel))
      }),
      { numRuns: 100 },
    )
  }, 60000)

  it('never lights more entries when one symbol is added to the pattern', () => {
    fc.assert(
      fc.property(pendingPattern, fc.constantFrom('.', '-'), (pattern, symbol) => {
        const before = litFor(pattern)
        const after = litFor(pattern + symbol)
        expect(after.length).toBeLessThanOrEqual(before.length)
        for (const label of after) expect(before).toContain(label)
      }),
      { numRuns: 100 },
    )
  }, 60000)
})