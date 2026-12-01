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
    ['dot', 'Dot switch, or J key'],
    ['dash', 'Dash switch, or K key'],
    ['next', 'Next switch, or L key'],
  ])('is a real button named for %s', (switchId, name) => {
    render(<PressButton switchId={switchId} handlers={makeHandlers()} />)
    expect(screen.getByRole('button', { name })).toBeTruthy()
  })

  it.each<[SwitchId, string]>([
    ['main', 'Space'],
    ['dot', 'DotJ'],
    ['dash', 'DashK'],
    ['next', 'NextL'],
  ])('shows its key on the face for %s, hidden from screen readers', (switchId, face) => {
    render(<PressButton switchId={switchId} handlers={makeHandlers()} />)
    const button = screen.getByRole('button')
    expect(button.textContent).toBe(face)
    expect(button.querySelector('.press-button__face')?.getAttribute('aria-hidden')).toBe('true')
    expect(button.querySelector('.key-cap')).not.toBeNull()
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
