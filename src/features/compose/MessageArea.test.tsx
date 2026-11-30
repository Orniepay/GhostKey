/// <reference types="vite/client" />
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EMPTY_EDITING_STATE, applyDecodeResult } from '../../core/morse'
import { readFileSync } from 'node:fs'
import { MESSAGE_HINT, MessageArea } from './MessageArea'

const css = readFileSync('src/features/compose/MessageArea.css', 'utf8')

function rule(selector: string): string {
  const match = new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)
  return match ? match[1] : ''
}

describe('MessageArea', () => {
  it('is a region named Message', () => {
    render(<MessageArea text="" />)
    expect(screen.getByRole('region', { name: 'Message' })).toBeTruthy()
  })

  it('is a glass card, and draws the blinking caret in CSS so the text stays exactly the message', () => {
    render(<MessageArea text="HI" />)
    expect(screen.getByTestId('message-area').className).toContain('glass')
    expect(screen.getByTestId('message-text').textContent).toBe('HI')
    expect(css).toMatch(/\.message-area__text::after[\s\S]*?animation:\s*message-caret\s+1\.6s/)
  })

  it('shows a short hint when empty and hides it when there is text', () => {
    const { rerender } = render(<MessageArea text="" />)
    expect(screen.getByText(MESSAGE_HINT)).toBeTruthy()
    expect(MESSAGE_HINT.split(' ').length).toBeLessThanOrEqual(8)
    rerender(<MessageArea text="H" />)
    expect(screen.queryByText(MESSAGE_HINT)).toBeNull()
    expect(screen.getByTestId('message-text').textContent).toBe('H')
  })

  it('wraps long text without truncating it', () => {
    const long = 'HELLO '.repeat(200).trim()
    render(<MessageArea text={long} />)
    expect(screen.getByTestId('message-text').textContent).toBe(long)
    const text = rule('.message-area__text')
    expect(text).not.toContain('text-overflow')
    expect(text).not.toMatch(/overflow(-[xy])?:\s*(hidden|clip)/)
    expect(text).toContain('overflow-wrap')
    expect(rule('.message-area')).not.toMatch(/overflow(-[xy])?:\s*(hidden|clip)/)
  })

  it('stays empty without an error when undo decodes on an empty message', () => {
    const out = applyDecodeResult(EMPTY_EDITING_STATE, {
      kind: 'action',
      action: 'undo',
    })
    expect(out.state.text).toBe('')
    expect(out.event).toBeNull()
    render(<MessageArea text={out.state.text} />)
    expect(screen.getByText(MESSAGE_HINT)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
