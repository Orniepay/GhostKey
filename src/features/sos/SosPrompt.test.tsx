import { readFileSync } from 'node:fs'
import { createRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SosPrompt } from './SosPrompt'

function setup(withPressButton = false) {
  const onSend = vi.fn<() => void>()
  const onCancel = vi.fn<() => void>()
  const announce = vi.fn<(text: string) => void>()
  const pressButtonRef = createRef<HTMLButtonElement>()
  render(
    <>
      <button ref={pressButtonRef}>Press</button>
      <SosPrompt
        onSend={onSend}
        onCancel={onCancel}
        announce={announce}
        pressButtonRef={withPressButton ? pressButtonRef : undefined}
      />
    </>,
  )
  return { onSend, onCancel, announce, pressButtonRef }
}

describe('SosPrompt', () => {
  it('is an alertdialog named "Send SOS alert?" with the title and help text', () => {
    setup()
    const dialog = screen.getByRole('alertdialog', { name: 'Send SOS alert?' })
    expect(dialog).toBeTruthy()
    expect(screen.getByText('Send SOS alert?').textContent).toBe('Send SOS alert?')
    expect(screen.getByText('Short press: send. Undo code: cancel.')).toBeTruthy()
  })

  it('uses a font size of at least 32px for the title, set in CSS', () => {
    const css = readFileSync('src/features/sos/SosPrompt.css', 'utf8')
    const rule = /\.sos-prompt__title\s*\{[^}]*font-size:\s*([\d.]+)rem/.exec(css)
    expect(Number(rule?.[1]) * 16).toBeGreaterThanOrEqual(32)
  })

  it('has Send alert and Cancel buttons and moves focus to Cancel on open', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Send alert' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
  })

  it('announces the open prompt once', () => {
    const { announce } = setup()
    expect(announce).toHaveBeenCalledTimes(1)
    expect(announce).toHaveBeenCalledWith('Send SOS alert? Press any switch to send, or undo to cancel')
  })

  it('sends on click and cancels on click', () => {
    const { onSend, onCancel } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Send alert' }))
    expect(onSend).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('returns focus to the press button after send or cancel', () => {
    const { pressButtonRef } = setup(true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(document.activeElement).toBe(pressButtonRef.current)
  })

  it('does not act on Space and stops its default action', () => {
    const { onSend, onCancel } = setup()
    for (const name of ['Send alert', 'Cancel']) {
      const button = screen.getByRole('button', { name })
      expect(fireEvent.keyDown(button, { key: ' ' })).toBe(false)
      expect(fireEvent.keyUp(button, { key: ' ' })).toBe(false)
    }
    expect(onSend).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('leaves Enter to the button, which clicks natively', () => {
    const { onSend } = setup()
    const button = screen.getByRole('button', { name: 'Send alert' })
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true)
    expect(onSend).not.toHaveBeenCalled()
  })

  it('never closes on its own', () => {
    vi.useFakeTimers()
    try {
      const { onSend, onCancel } = setup()
      vi.advanceTimersByTime(10 * 60 * 1000)
      expect(screen.getByRole('alertdialog')).toBeTruthy()
      expect(onSend).not.toHaveBeenCalled()
      expect(onCancel).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
