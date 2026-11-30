/// <reference types="vite/client" />
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createInitialInputState, type SwitchId, type SwitchMode } from '../../core/morse'
import type { PointerHandlers } from '../../hooks/use-switch-controller'
import { createFakeClock, createFakeMatchMedia } from '../../test-support/fakes'
import { InputArea } from './InputArea'

function setup(mode: SwitchMode, calmMode = false) {
  const down = vi.fn()
  const up = vi.fn()
  const handlersFor = (switchId: SwitchId): PointerHandlers => ({
    onPointerDown: () => down(switchId),
    onPointerUp: () => up(switchId),
    onPointerCancel: () => up(switchId),
    onLostPointerCapture: () => up(switchId),
  })
  const fake = createFakeMatchMedia(false)
  const clock = createFakeClock()
  render(
    <InputArea
      mode={mode}
      calmMode={calmMode}
      reducedMotion={false}
      inputState={createInitialInputState(mode)}
      finishedResults={[]}
      pressButtonHandlers={handlersFor}
      clock={clock}
      matchMedia={fake.matchMedia}
    />,
  )
  return { down, up }
}

describe('InputArea', () => {
  it('shows one button in one-switch mode', () => {
    setup('one-switch')
    const buttons = screen.getAllByRole('button')
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Switch, or Space key'])
  })

  it('shows dot and dash buttons in two-switch mode', () => {
    setup('two-switch')
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(names).toEqual(['Dot switch, or J key', 'Dash switch, or K key'])
  })

  it('shows dot, dash, and next buttons in three-switch mode', () => {
    setup('three-switch')
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(names).toEqual([
      'Dot switch, or J key',
      'Dash switch, or K key',
      'Next switch, or L key',
    ])
  })

  it('shows the hold icon, tape, and chart together', () => {
    setup('one-switch')
    expect(screen.getByTestId('hold-icon')).toBeTruthy()
    expect(screen.getByText('Waiting for your first press')).toBeTruthy()
    expect(screen.getAllByRole('listitem').length).toBe(43)
  })

  it('sends pointer presses for the right switch', () => {
    const { down, up } = setup('two-switch')
    const dash = screen.getByRole('button', { name: 'Dash switch, or K key' })
    fireEvent.pointerDown(dash)
    fireEvent.pointerUp(dash)
    expect(down).toHaveBeenCalledWith('dash')
    expect(up).toHaveBeenCalledWith('dash')
  })

  it('draws the hold icon in Calm mode without errors', () => {
    setup('one-switch', true)
    expect(screen.getByTestId('hold-icon')).toBeTruthy()
  })
})
