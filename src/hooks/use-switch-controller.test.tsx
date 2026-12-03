import { act, renderHook } from '@testing-library/react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  blockingModifierFlags,
  mappedKey,
  modifierFlags,
  switchMode,
  unmappedKey,
} from '../test-support/main-screen-arbitraries'
import {
  DEFAULT_TIMING_SETTINGS,
  EMPTY_EDITING_STATE,
  type PipelineResult,
  type SwitchMode,
} from '../core/morse'
import { createFakeClock, type FakeClock } from '../test-support/fakes'
import { useSwitchController } from './use-switch-controller'

interface FakeRaf {
  pending: () => number
  runFrame: () => void
  cancelled: number[]
}

function installFakeRaf(): FakeRaf {
  let nextId = 1
  const callbacks = new Map<number, FrameRequestCallback>()
  const cancelled: number[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
    const id = nextId++
    callbacks.set(id, cb)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    cancelled.push(id)
    callbacks.delete(id)
  })
  return {
    pending: () => callbacks.size,
    cancelled,
    runFrame: () => {
      const entries = [...callbacks.entries()]
      callbacks.clear()
      for (const [, cb] of entries) cb(0)
    },
  }
}

function key(type: 'keydown' | 'keyup', init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init })
  act(() => {
    window.dispatchEvent(event)
  })
  return event
}

function pointerEvent(): { event: ReactPointerEvent<HTMLElement>; capture: ReturnType<typeof vi.fn> } {
  const capture = vi.fn()
  const event = {
    pointerId: 7,
    currentTarget: { setPointerCapture: capture },
  } as unknown as ReactPointerEvent<HTMLElement>
  return { event, capture }
}

describe('useSwitchController', () => {
  let raf: FakeRaf
  let clock: FakeClock
  let results: PipelineResult[]

  beforeEach(() => {
    raf = installFakeRaf()
    clock = createFakeClock(1000)
    results = []
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function setup(mode: SwitchMode = 'one-switch') {
    return renderHook(
      ({ mode: m }: { mode: SwitchMode }) =>
        useSwitchController(m, clock, {
          editingState: EMPTY_EDITING_STATE,
          onPipelineResult: (r) => {
            results.push(r)
          },
        }),
      { initialProps: { mode } },
    )
  }

  it('Space down and up gives one press-start and one press-end', () => {
    const { result } = setup()
    key('keydown', { key: ' ' })
    expect(result.current.heldSwitches.has('main')).toBe(true)
    clock.advance(100)
    key('keyup', { key: ' ' })
    expect(result.current.heldSwitches.size).toBe(0)
    expect(results).toHaveLength(2)
    expect(result.current.inputState.pendingPattern).toBe('.')
  })

  it('a long press is a dash', () => {
    const { result } = setup()
    key('keydown', { key: ' ' })
    clock.advance(DEFAULT_TIMING_SETTINGS.dashLimitMs + 100)
    key('keyup', { key: ' ' })
    expect(result.current.inputState.pendingPattern).toBe('-')
  })

  it('maps F and J in two-switch mode, and Space only in three-switch mode', () => {
    const two = setup('two-switch')
    key('keydown', { key: 'F' })
    clock.advance(100)
    key('keyup', { key: 'F' })
    key('keydown', { key: 'j' })
    clock.advance(100)
    key('keyup', { key: 'j' })
    expect(two.result.current.inputState.pendingPattern).toBe('.-')
    const before = results.length
    const space = key('keydown', { key: ' ' })
    expect(results).toHaveLength(before)
    expect(space.defaultPrevented).toBe(false)
    two.unmount()

    const three = setup('three-switch')
    expect(key('keydown', { key: ' ' }).defaultPrevented).toBe(true)
    expect(three.result.current.heldSwitches.has('next')).toBe(true)
  })

  it('ends the letter with Space in three-switch mode', () => {
    const { result } = setup('three-switch')
    key('keydown', { key: 'f' })
    clock.advance(100)
    key('keyup', { key: 'f' })
    key('keydown', { key: 'j' })
    clock.advance(100)
    key('keyup', { key: 'j' })
    key('keydown', { key: ' ' })
    clock.advance(100)
    key('keyup', { key: ' ' })
    expect(results.at(-1)?.finishedPattern).toBe('.-')
    expect(result.current.inputState.pendingPattern).toBe('')
  })

  it('ignores repeats but still calls preventDefault', () => {
    setup()
    key('keydown', { key: ' ' })
    const repeat = key('keydown', { key: ' ', repeat: true })
    expect(repeat.defaultPrevented).toBe(true)
    expect(results).toHaveLength(1)
  })

  it('lets Control, Alt, Meta combinations and unmapped keys pass through', () => {
    setup()
    for (const init of [
      { key: ' ', ctrlKey: true },
      { key: ' ', altKey: true },
      { key: ' ', metaKey: true },
      { key: 'a' },
    ]) {
      expect(key('keydown', init).defaultPrevented).toBe(false)
    }
    expect(results).toHaveLength(0)
  })

  it('prevents default for mapped keys on key up too', () => {
    setup()
    key('keydown', { key: ' ' })
    expect(key('keyup', { key: ' ' }).defaultPrevented).toBe(true)
  })

  it('blur sends one release per held switch', () => {
    const { result } = setup('three-switch')
    key('keydown', { key: 'f' })
    key('keydown', { key: 'j' })
    const before = results.length
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(results).toHaveLength(before + 2)
    expect(result.current.heldSwitches.size).toBe(0)
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(results).toHaveLength(before + 2)
  })

  it('a hidden page releases held switches', () => {
    const { result } = setup()
    key('keydown', { key: ' ' })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current.heldSwitches.size).toBe(0)
    vi.restoreAllMocks()
  })

  it('pointer leaving the button keeps the press; pointerup releases', () => {
    const { result } = setup()
    const handlers = result.current.pressButtonHandlers('main')
    const { event, capture } = pointerEvent()
    act(() => {
      handlers.onPointerDown(event)
    })
    expect(capture).toHaveBeenCalledWith(7)
    expect(result.current.heldSwitches.has('main')).toBe(true)
    clock.advance(100)
    act(() => {
      handlers.onPointerUp(event)
      handlers.onLostPointerCapture(event)
    })
    expect(result.current.heldSwitches.size).toBe(0)
    expect(results).toHaveLength(2)
  })

  it('pointercancel and lostpointercapture release', () => {
    const { result } = setup()
    const handlers = result.current.pressButtonHandlers('main')
    const { event } = pointerEvent()
    act(() => {
      handlers.onPointerDown(event)
      handlers.onPointerCancel(event)
    })
    expect(result.current.heldSwitches.size).toBe(0)
    act(() => {
      handlers.onPointerDown(event)
      handlers.onLostPointerCapture(event)
    })
    expect(result.current.heldSwitches.size).toBe(0)
  })

  it('ignores a pointer press for a switch the mode does not have', () => {
    const { result } = setup('one-switch')
    const { event } = pointerEvent()
    act(() => {
      result.current.pressButtonHandlers('dot').onPointerDown(event)
    })
    expect(results).toHaveLength(0)
  })

  it('sends a release before the next frame with its own time', () => {
    const { result } = setup()
    key('keydown', { key: ' ' })
    expect(raf.pending()).toBe(1)
    clock.advance(120)
    key('keyup', { key: ' ' })
    expect(results).toHaveLength(2)
    expect(result.current.inputState.pendingPattern).toBe('.')
  })

  it('drives time-passed from the frame loop and stays idle otherwise', () => {
    setup()
    expect(raf.pending()).toBe(0)
    key('keydown', { key: ' ' })
    const before = results.length
    clock.advance(50)
    act(() => {
      raf.runFrame()
    })
    expect(results).toHaveLength(before + 1)
  })

  it('releases held switches, then sends one mode-change', () => {
    const { result, rerender } = setup('two-switch')
    key('keydown', { key: 'f' })
    const before = results.length
    rerender({ mode: 'three-switch' })
    const added = results.slice(before)
    expect(added).toHaveLength(2)
    expect(added[0]?.inputState.mode).toBe('two-switch')
    expect(added[0]?.inputState.heldSwitches.size).toBe(0)
    expect(added[1]?.inputState.mode).toBe('three-switch')
    expect(result.current.inputState.mode).toBe('three-switch')
  })

  it('sends no mode-change when the mode is unchanged', () => {
    const { rerender } = setup('two-switch')
    rerender({ mode: 'two-switch' })
    expect(results).toHaveLength(0)
  })

  it('removes listeners and cancels the frame request on unmount', () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const { unmount } = setup()
    key('keydown', { key: ' ' })
    unmount()
    const removed = remove.mock.calls.map((c) => c[0])
    for (const type of ['keydown', 'keyup', 'blur', 'visibilitychange']) {
      expect(removed).toContain(type)
    }
    expect(raf.cancelled).toHaveLength(1)
    const count = results.length
    key('keyup', { key: ' ' })
    expect(results).toHaveLength(count)
    remove.mockRestore()
  })

  // Feature: main-screen, Property 24: Unmapped keys never change application state
  // Validates: Requirements 16.15
  it('Property 24: unmapped keys and blocking-modifier keys change no state', () => {
    const unmappedEvent = fc.record({
      key: unmappedKey,
      mods: modifierFlags,
      isDown: fc.boolean(),
      repeat: fc.boolean(),
    })
    const blockedEvent = fc.record({
      key: mappedKey,
      mods: blockingModifierFlags,
      isDown: fc.boolean(),
      repeat: fc.boolean(),
    })
    fc.assert(
      fc.property(
        switchMode,
        fc.array(fc.oneof(unmappedEvent, blockedEvent), { minLength: 1, maxLength: 12 }),
        (mode, events) => {
          results = []
          const { result, unmount } = setup(mode)
          // Build a non-empty state first: one finished dot press.
          const startKey = mode === 'one-switch' ? ' ' : 'f'
          key('keydown', { key: startKey })
          clock.advance(100)
          key('keyup', { key: startKey })
          const inputBefore = result.current.inputState
          const resultsBefore = results.length
          const textBefore = document.body.textContent

          let allowed = true
          for (const e of events) {
            const dispatched = key(e.isDown ? 'keydown' : 'keyup', {
              key: e.key,
              repeat: e.repeat,
              ctrlKey: e.mods.ctrlKey,
              altKey: e.mods.altKey,
              metaKey: e.mods.metaKey,
            })
            if (dispatched.defaultPrevented) allowed = false
          }

          const unchanged =
            result.current.inputState === inputBefore &&
            results.length === resultsBefore &&
            document.body.textContent === textBefore
          unmount()
          return allowed && unchanged
        },
      ),
      { numRuns: 100 },
    )
  })

  it('sends the previous higher time when the clock goes backwards', () => {
    const { result } = setup()
    key('keydown', { key: ' ' })
    clock.advance(100)
    key('keyup', { key: ' ' })
    clock.set(200)
    key('keydown', { key: ' ' })
    expect(result.current.inputState.heldSwitches.get('main')).toBe(1100)
  })
})
