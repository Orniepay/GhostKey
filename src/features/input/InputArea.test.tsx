/// <reference types="vite/client" />
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInitialInputState, type InputState, type SwitchId, type SwitchMode } from '../../core/morse'
import type { PointerHandlers } from '../../hooks/use-switch-controller'
import { createFakeClock, createFakeMatchMedia } from '../../test-support/fakes'
import { InputArea, ONE_SWITCH_HINT } from './InputArea'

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
    expect(names).toEqual(['Dot switch, or F key', 'Dash switch, or J key'])
  })

  it('shows dot, dash, and end letter buttons in three-switch mode', () => {
    setup('three-switch')
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(names).toEqual([
      'Dot switch, or F key',
      'Dash switch, or J key',
      'End letter switch, or Space key',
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
    const dash = screen.getByRole('button', { name: 'Dash switch, or J key' })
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

describe('InputArea hints', () => {
  const hint = () => screen.getByTestId('stage-hint').textContent

  it('says "Tap for a dot. Hold for a dash." in one-switch mode', () => {
    setup('one-switch')
    expect(hint()).toBe(ONE_SWITCH_HINT)
    expect(ONE_SWITCH_HINT).toBe('Tap for a dot. Hold for a dash.')
  })

  it('names the F and J keys in two-switch mode', () => {
    setup('two-switch')
    expect(hint()).toBe('F for 🎃 dot, J for 👻 dash')
  })

  it('adds "Space ends the letter" in three-switch mode', () => {
    setup('three-switch')
    expect(hint()).toBe('F for 🎃 dot, J for 👻 dash, Space ends the letter')
  })

  it('drops the emoji in Calm mode', () => {
    setup('three-switch', true)
    expect(hint()).toBe('F for dot, J for dash, Space ends the letter')
  })

  it('never uses a middle dot that could look like a Morse dot', () => {
    for (const mode of ['one-switch', 'two-switch', 'three-switch'] as const) {
      const { unmount } = render(
        <InputArea
          mode={mode}
          calmMode={false}
          reducedMotion={false}
          inputState={createInitialInputState(mode)}
          finishedResults={[]}
          pressButtonHandlers={() => ({
            onPointerDown: () => undefined,
            onPointerUp: () => undefined,
            onPointerCancel: () => undefined,
            onLostPointerCapture: () => undefined,
          })}
          clock={createFakeClock()}
          matchMedia={createFakeMatchMedia(false).matchMedia}
        />,
      )
      expect(screen.getByTestId('stage-hint').textContent).not.toContain('·')
      unmount()
    }
  })
})

describe('InputArea hold redraw', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function heldState(startMs: number): InputState {
    return { ...createInitialInputState('one-switch'), heldSwitches: new Map<SwitchId, number>([['main', startMs]]) }
  }

  function renderHeld(inputState: InputState, clock: { now: () => number }) {
    const noop = () => undefined
    const handlers = { onPointerDown: noop, onPointerUp: noop, onPointerCancel: noop, onLostPointerCapture: noop }
    const props = {
      mode: 'one-switch' as const,
      calmMode: false,
      reducedMotion: false,
      finishedResults: [],
      pressButtonHandlers: () => handlers,
      clock,
      matchMedia: createFakeMatchMedia(false).matchMedia,
    }
    const view = render(<InputArea {...props} inputState={inputState} />)
    return { ...view, rerenderWith: (next: InputState) => view.rerender(<InputArea {...props} inputState={next} />) }
  }

  it('redraws the ring on each animation frame while the one-switch key is held', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    const clock = createFakeClock(1000)
    renderHeld(heldState(1000), clock)
    const progress = () => Number(screen.getByTestId('hold-icon').getAttribute('data-progress'))
    const before = progress()
    clock.advance(200)
    act(() => {
      for (const callback of frames.splice(0)) callback(0)
    })
    expect(progress()).toBeGreaterThan(before)
    expect(frames.length).toBeGreaterThan(0)
  })

  it('turns the pumpkin into the ghost at the dash limit while the key is still held', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    const clock = createFakeClock(1000)
    const state = heldState(1000)
    renderHeld(state, clock)
    const icon = () => screen.getByTestId('hold-icon').getAttribute('data-icon')
    expect(icon()).toBe('pumpkin')
    clock.advance(state.timingSettings.dashLimitMs)
    act(() => {
      for (const callback of frames.splice(0)) callback(0)
    })
    expect(icon()).toBe('ghost')
  })

  it('stops asking for frames after the key is released', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    const clock = createFakeClock(1000)
    const { rerenderWith } = renderHeld(heldState(1000), clock)
    rerenderWith(createInitialInputState('one-switch'))
    act(() => {
      for (const callback of frames.splice(0)) callback(0)
    })
    expect(frames).toHaveLength(0)
  })
})
