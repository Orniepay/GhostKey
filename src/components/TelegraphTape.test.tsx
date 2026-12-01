/// <reference types="vite/client" />
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DecodeResult } from '../core/morse'
import { createFakeMatchMedia } from '../test-support/fakes'
import { EMPTY_TAPE_HINT, INVALID_LABEL, TelegraphTape } from './TelegraphTape'
import { UNKNOWN_PATTERN_PHRASE } from './telegraph-tape-model'

const A: DecodeResult = { kind: 'character', character: 'A' }
const B: DecodeResult = { kind: 'character', character: 'B' }
const BAD: DecodeResult = { kind: 'invalid', pattern: '......' }
const SPACE: DecodeResult = { kind: 'action', action: 'space' }

function renderTape(
  finished: readonly DecodeResult[],
  pending = '',
  calm = false,
  reduced = false,
) {
  const fake = createFakeMatchMedia(reduced)
  return render(
    <TelegraphTape
      finishedResults={finished}
      pendingPattern={pending}
      calm={calm}
      matchMedia={fake.matchMedia}
    />,
  )
}

describe('TelegraphTape', () => {
  it('shows a visible hint that screen readers also read when empty', () => {
    renderTape([])
    const hint = screen.getByText(EMPTY_TAPE_HINT)
    expect(hint.closest('[aria-hidden="true"]')).toBeNull()
    expect(screen.queryAllByTestId('tape-symbol')).toHaveLength(0)
    expect(screen.queryByTestId('tape-accessible-text')).toBeNull()
  })

  it('draws pumpkins and ghosts in Halloween mode, oldest first', () => {
    renderTape([A, B])
    const symbols = screen.getAllByTestId('tape-symbol').map((s) => s.getAttribute('data-symbol'))
    expect(symbols).toEqual(['.', '-', '-', '.', '.', '.'])
    expect(screen.getAllByTestId('tape-symbol')[0].querySelector('img')).not.toBeNull()
  })

  it('draws · and − in Calm mode', () => {
    renderTape([A], '', true)
    const text = screen.getAllByTestId('tape-symbol').map((s) => s.textContent)
    expect(text).toEqual(['·', '−'])
    expect(document.querySelector('img')).toBeNull()
  })

  it('puts exactly one divider between groups and none at the ends', () => {
    renderTape([A, B, A])
    expect(screen.getAllByTestId('tape-divider')).toHaveLength(2)
    const row = screen.getByTestId('telegraph-tape').querySelector('.telegraph-tape__row')
    expect(row?.firstElementChild?.getAttribute('data-testid')).toBe('tape-group')
    expect(row?.lastElementChild?.getAttribute('data-testid')).toBe('tape-group')
  })

  it('shows no divider for a single finished group', () => {
    renderTape([A])
    expect(screen.queryAllByTestId('tape-divider')).toHaveLength(0)
  })

  it('shows pending symbols after a divider when a group is finished', () => {
    renderTape([A], '-.')
    const row = screen.getByTestId('telegraph-tape').querySelector('.telegraph-tape__row')
    const kinds = Array.from(row?.children ?? []).map((c) => c.getAttribute('data-testid'))
    expect(kinds).toEqual(['tape-group', 'tape-divider', 'tape-pending'])
    expect(screen.getByTestId('tape-pending').children).toHaveLength(2)
  })

  it('shows pending symbols without a divider when nothing is finished', () => {
    renderTape([], '.')
    expect(screen.queryAllByTestId('tape-divider')).toHaveLength(0)
    expect(screen.getByTestId('tape-pending').children).toHaveLength(1)
    expect(screen.queryByText(EMPTY_TAPE_HINT)).toBeNull()
  })

  it('shows the decoded letter above each finished group, but not for pending or invalid groups', () => {
    const { container } = renderTape([A, SPACE, BAD, B], '.-')
    const captions = [...container.querySelectorAll('.telegraph-tape__caption')]
    expect(captions.map((c) => c.textContent)).toEqual(['A', 'Space', 'B'])
    for (const caption of captions) expect(caption.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByTestId('tape-pending').querySelector('.telegraph-tape__caption')).toBeNull()
  })

  it('marks an invalid group with a text label and a distinct shape class', () => {
    renderTape([A, BAD])
    const groups = screen.getAllByTestId('tape-group')
    expect(groups[0].getAttribute('data-invalid')).toBeNull()
    expect(groups[1].getAttribute('data-invalid')).toBe('true')
    expect(groups[1].className).toContain('telegraph-tape__group--invalid')
    expect(screen.getByTestId('tape-invalid-label').textContent).toBe(INVALID_LABEL)
    expect(screen.getAllByTestId('tape-invalid-label')).toHaveLength(1)
  })

  it('hides symbols from screen readers and gives the decoded text', () => {
    renderTape([A, SPACE, BAD])
    for (const s of screen.getAllByTestId('tape-symbol')) {
      expect(s.getAttribute('aria-hidden')).toBe('true')
    }
    expect(screen.getByTestId('tape-accessible-text').textContent).toBe(
      `A, space, ${UNKNOWN_PATTERN_PHRASE}`,
    )
  })

  it('is a focusable region so the keyboard can scroll it', () => {
    renderTape([A])
    const tape = screen.getByRole('region', { name: 'Telegraph tape' })
    expect(tape.getAttribute('tabindex')).toBe('0')
  })

  it('keeps every pattern, however many there are', () => {
    renderTape(Array.from({ length: 200 }, () => A))
    expect(screen.getAllByTestId('tape-group')).toHaveLength(200)
  })

  it('scrolls to the newest symbol on each change, instantly', () => {
    const fake = createFakeMatchMedia(true)
    const { rerender } = render(
      <TelegraphTape finishedResults={[A]} pendingPattern="" calm={false} matchMedia={fake.matchMedia} />,
    )
    const tape = screen.getByTestId('telegraph-tape')
    expect(tape.getAttribute('data-reduced-motion')).toBe('true')
    Object.defineProperty(tape, 'scrollWidth', { value: 500, configurable: true })
    rerender(
      <TelegraphTape finishedResults={[A]} pendingPattern="." calm={false} matchMedia={fake.matchMedia} />,
    )
    expect(tape.scrollLeft).toBe(500)
  })

  it('scrolls to the end without reduced motion too', () => {
    const { rerender } = renderTape([A])
    const tape = screen.getByTestId('telegraph-tape')
    expect(tape.getAttribute('data-reduced-motion')).toBe('false')
    Object.defineProperty(tape, 'scrollWidth', { value: 300, configurable: true })
    rerender(
      <TelegraphTape finishedResults={[A, B]} pendingPattern="" calm={false} />,
    )
    expect(tape.scrollLeft).toBe(300)
  })

  it('shows exactly the remaining patterns after undo, with no leftover divider', () => {
    const { rerender } = renderTape([A, B], '.')
    expect(screen.getAllByTestId('tape-divider')).toHaveLength(2)
    rerender(<TelegraphTape finishedResults={[A, B]} pendingPattern="" calm={false} />)
    expect(screen.getAllByTestId('tape-divider')).toHaveLength(1)
    expect(screen.queryByTestId('tape-pending')).toBeNull()
    rerender(<TelegraphTape finishedResults={[A]} pendingPattern="" calm={false} />)
    expect(screen.queryAllByTestId('tape-divider')).toHaveLength(0)
    expect(screen.getAllByTestId('tape-symbol')).toHaveLength(2)
    rerender(<TelegraphTape finishedResults={[]} pendingPattern="" calm={false} />)
    expect(screen.getByText(EMPTY_TAPE_HINT)).toBeTruthy()
  })
})
