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
  return render(
    <MorseChart pendingPattern={pending} calm={calm} matchMedia={fake.matchMedia} />,
  )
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

  it('draws one dot or dash mark for every symbol, and no pumpkins or ghosts', () => {
    renderChart()
    const symbols = screen.getAllByTestId('chart-symbol')
    const total = matchingCharacters('').reduce((n, e) => n + e.pattern.length, 0)
    expect(symbols).toHaveLength(total)
    for (const s of symbols) {
      const marks = within(s).getAllByTestId('chart-mark')
      expect(marks).toHaveLength(1)
      expect(marks[0].className).toContain(s.getAttribute('data-symbol') === '.' ? 'mark--dot' : 'mark--dash')
    }
    expect(screen.queryAllByTestId('chart-icon')).toHaveLength(0)
    expect(document.querySelector('img')).toBeNull()
  })

  it('explains the two marks in a legend next to the title, using the same marks as the chart', () => {
    renderChart()
    const legend = screen.getByTestId('chart-legend')
    expect(legend.getAttribute('aria-hidden')).toBe('true')
    expect(legend.textContent).toBe('dotdash')
    expect(legend.querySelectorAll('.morse-chart__mark--dot')).toHaveLength(1)
    expect(legend.querySelectorAll('.morse-chart__mark--dash')).toHaveLength(1)
    expect(legend.parentElement?.querySelector('h2')?.textContent).toBe('Morse chart')
  })

  it('draws marks only in Calm mode too', () => {
    renderChart('', true)
    expect(screen.queryAllByTestId('chart-icon')).toHaveLength(0)
    expect(document.querySelector('img')).toBeNull()
    expect(screen.getAllByTestId('chart-mark').length).toBeGreaterThan(0)
  })

  it('lays the entries out like the classic chart: A to M, N to Z, then numbers and punctuation', () => {
    renderChart()
    const lists = [...document.querySelectorAll('.morse-chart__columns > ul')]
    expect(lists).toHaveLength(3)
    const names = lists.map((list) =>
      [...list.querySelectorAll('.morse-chart__name')].map((el) => el.textContent).join(''),
    )
    expect(names).toEqual(['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ', '1234567890.,?'])
  })

  it('shows the four special codes as chips under the columns, with SOS marked', () => {
    renderChart()
    const chips = [...document.querySelectorAll('.morse-chart__specials > li')]
    expect(chips.map((chip) => chip.querySelector('.morse-chart__name')?.textContent)).toEqual([
      'Space',
      'Confirm',
      'Undo',
      'SOS',
    ])
    expect(chips.map((chip) => chip.getAttribute('data-action'))).toEqual(['space', 'confirm', 'undo', 'sos'])
    const css = readFileSync('src/components/MorseChart.css', 'utf8')
    expect(css).toMatch(/\[data-action='sos'\]\s*\{[^}]*var\(--sos\)/)
  })
  it('highlights every entry while the pending pattern is empty', () => {
    renderChart('')
    expect(litLabels()).toHaveLength(43)
  })

  it('highlights exactly the matching entries and dims the others to about 30 percent', () => {
    renderChart('.-')
    expect(litLabels()).toEqual(matchingCharacters('.-').map(entryAccessibleLabel))
    expect(litLabels()).toHaveLength(9) // A R W L P J 1 period, and the confirm code
    expect(screen.getByTestId('morse-chart').getAttribute('data-filtering')).toBe('true')
    const css = readFileSync('src/components/MorseChart.css', 'utf8')
    expect(css).toMatch(/\[data-filtering='true'\]\s+\.morse-chart__entry\s*\{[^}]*opacity:\s*0\.3/)
    expect(css).toMatch(/\[data-highlighted='true'\]\s*\{[^}]*opacity:\s*1[^}]*background:[^}]*var\(--pumpkin\)/)
  })

  it('does not dim anything while no symbol is pending', () => {
    renderChart('')
    expect(screen.getByTestId('morse-chart').getAttribute('data-filtering')).toBe('false')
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
    expect(css).toMatch(/\[data-reduced-motion='false'\][^{]*\{[^}]*transition:\s*opacity 220ms/)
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