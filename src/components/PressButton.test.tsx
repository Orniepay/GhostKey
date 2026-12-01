import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { SwitchId } from '../core/morse'
import type { PointerHandlers } from '../hooks/use-switch-controller'
import { PressButton } from './PressButton'

function makeHandlers(): PointerHandlers {
  return {
    onPointerDown: vi.fn<PointerHandlers['onPointerDown']>(),
    onPointerUp: vi.fn<PointerHandlers['onPointerUp']>(),
    onPointerCancel: vi.fn<PointerHandlers['onPointerCancel']>(),
    onLostPointerCapture: vi.fn<PointerHandlers['onLostPointerCapture']>(),
  }
}

describe('PressButton', () => {
  it.each<[SwitchId, string]>([
    ['main', 'Switch, or Space key'],
    ['dot', 'Dot switch, or F key'],
    ['dash', 'Dash switch, or J key'],
    ['next', 'End letter switch, or Space key'],
  ])('is a real button named for %s', (switchId, name) => {
    render(<PressButton switchId={switchId} handlers={makeHandlers()} />)
    expect(screen.getByRole('button', { name })).toBeTruthy()
  })

  it.each<[SwitchId, string, string]>([
    ['main', 'Hold', 'Space'],
    ['dot', 'Dot', 'F'],
    ['dash', 'Dash', 'J'],
    ['next', 'End letter', 'Space'],
  ])('shows the %s pill as a word and its key', (switchId, word, key) => {
    render(<PressButton switchId={switchId} handlers={makeHandlers()} />)
    const button = screen.getByRole('button')
    expect(button.querySelector('.press-button__verb')?.textContent).toBe(word)
    expect(button.querySelector('.press-button__key')?.textContent).toBe(key)
  })

  it('uses the press-button class that sets the 96 px minimum size', () => {
    render(<PressButton switchId="main" handlers={makeHandlers()} />)
    expect(screen.getByRole('button').className).toContain('press-button')
  })

  it('passes pointer down, up, cancel, and lost capture to the handlers', () => {
    const handlers = makeHandlers()
    render(<PressButton switchId="main" handlers={handlers} />)
    const button = screen.getByRole('button')
    fireEvent.pointerDown(button)
    fireEvent.pointerUp(button)
    fireEvent.pointerCancel(button)
    fireEvent.lostPointerCapture(button)
    expect(handlers.onPointerDown).toHaveBeenCalledTimes(1)
    expect(handlers.onPointerUp).toHaveBeenCalledTimes(1)
    expect(handlers.onPointerCancel).toHaveBeenCalledTimes(1)
    expect(handlers.onLostPointerCapture).toHaveBeenCalledTimes(1)
  })

  it('blocks the Space key from activating the button', () => {
    const onActivate = vi.fn()
    render(<PressButton switchId="main" handlers={makeHandlers()} onActivate={onActivate} />)
    const button = screen.getByRole('button')
    // fireEvent returns false when the event's default action was prevented.
    expect(fireEvent.keyDown(button, { key: ' ' })).toBe(false)
    expect(fireEvent.keyUp(button, { key: ' ' })).toBe(false)
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('leaves Enter alone and activates on click', () => {
    const onActivate = vi.fn()
    render(<PressButton switchId="main" handlers={makeHandlers()} onActivate={onActivate} />)
    const button = screen.getByRole('button')
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true)
    fireEvent.click(button)
    expect(onActivate).toHaveBeenCalledTimes(1)
  })
})
