import { useEffect, useMemo, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  applyInputEvent,
  createInitialInputState,
  type EditingState,
  type InputEvent,
  type InputState,
  type PipelineResult,
  type SwitchId,
  type SwitchMode,
} from '../core/morse'
import { createMonotonicClock } from '../services/clock'
import { shouldRequestFrame, useFrameLoop } from './use-frame-loop'
import { flushHeldSwitches, mapKeyToSwitch } from './switch-key-mapping'

export interface PointerHandlers {
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onLostPointerCapture: (event: ReactPointerEvent<HTMLElement>) => void
}

export interface SwitchControllerOptions {
  /** The current message state. The hook passes it to `applyInputEvent`. */
  readonly editingState: EditingState
  /** Called synchronously with every pipeline result. */
  readonly onPipelineResult: (result: PipelineResult) => void
}

export interface SwitchController {
  readonly inputState: InputState
  readonly heldSwitches: ReadonlySet<SwitchId>
  readonly pressButtonHandlers: (switchId: SwitchId) => PointerHandlers
  /** Releases every held switch, then sends one mode-change for the current mode. Clears the pending pattern. */
  readonly resetInput: () => void
}

/** The key that works each switch, used to ask the mapping whether a mode has the switch. */
const KEY_FOR_SWITCH: Readonly<Record<SwitchId, string>> = {
  main: ' ',
  dot: 'j',
  dash: 'k',
  next: 'l',
}

interface Engine {
  readonly clock: { now: () => number }
  readonly send: (event: InputEvent) => void
  readonly releaseAll: () => void
  readonly changeMode: (mode: SwitchMode) => void
  readonly resetInput: () => void
  readonly setEditingState: (state: EditingState) => void
  readonly setCallbacks: (
    onResult: (result: PipelineResult) => void,
    onInput: (state: InputState) => void,
    rawClock: { now: () => number },
  ) => void
  readonly attach: () => () => void
  readonly pressButtonHandlers: (switchId: SwitchId) => PointerHandlers
}

/** All mutable input state lives here, outside React render. */
function createEngine(mode: SwitchMode, editingState: EditingState): Engine {
  let input = createInitialInputState(mode)
  let editing = editingState
  let currentMode = mode
  const held = new Set<SwitchId>()
  let rawClock: { now: () => number } = { now: () => 0 }
  let onResult: (result: PipelineResult) => void = () => undefined
  let onInput: (state: InputState) => void = () => undefined
  const clock = createMonotonicClock(() => rawClock.now())

  const send = (event: InputEvent): void => {
    const result = applyInputEvent(input, editing, event)
    input = result.inputState
    editing = result.editingState
    onInput(result.inputState)
    onResult(result)
  }

  const press = (kind: 'press-start' | 'press-end', switchId: SwitchId): void => {
    if (kind === 'press-start') held.add(switchId)
    else held.delete(switchId)
    send({ kind, switchId, atMs: clock.now() })
  }

  const releaseAll = (): void => {
    for (const switchId of flushHeldSwitches(held)) press('press-end', switchId)
  }

  const handleKey =
    (isDown: boolean) =>
    (event: KeyboardEvent): void => {
      const blocking = event.ctrlKey || event.altKey || event.metaKey
      // Ask which switch the key controls in this mode, ignoring held state.
      const probe = mapKeyToSwitch(currentMode, event.key, true, false, blocking)
      if (probe.kind === 'none') return
      // The key maps to a switch, so the browser default never runs (repeats too).
      event.preventDefault()
      const mapping = mapKeyToSwitch(
        currentMode,
        event.key,
        isDown,
        held.has(probe.switchId),
        blocking,
      )
      if (mapping.kind === 'none') return
      press(mapping.kind, mapping.switchId)
    }

  const onKeyDown = handleKey(true)
  const onKeyUp = handleKey(false)
  const onBlur = (): void => {
    releaseAll()
  }
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') releaseAll()
  }

  const pointerPress = (isDown: boolean, switchId: SwitchId): void => {
    const mapping = mapKeyToSwitch(
      currentMode,
      KEY_FOR_SWITCH[switchId],
      isDown,
      held.has(switchId),
      false,
    )
    if (mapping.kind === 'none') return
    press(mapping.kind, mapping.switchId)
  }

  return {
    clock,
    send,
    releaseAll,
    changeMode: (next) => {
      if (next === currentMode) return
      releaseAll()
      send({ kind: 'mode-change', mode: next })
      currentMode = next
    },
    resetInput: () => {
      releaseAll()
      send({ kind: 'mode-change', mode: currentMode })
    },
    setEditingState: (state) => {
      editing = state
    },
    setCallbacks: (nextOnResult, nextOnInput, nextRawClock) => {
      onResult = nextOnResult
      onInput = nextOnInput
      rawClock = nextRawClock
    },
    attach: () => {
      window.addEventListener('keydown', onKeyDown)
      window.addEventListener('keyup', onKeyUp)
      window.addEventListener('blur', onBlur)
      window.addEventListener('visibilitychange', onVisibility)
      return () => {
        window.removeEventListener('keydown', onKeyDown)
        window.removeEventListener('keyup', onKeyUp)
        window.removeEventListener('blur', onBlur)
        window.removeEventListener('visibilitychange', onVisibility)
      }
    },
    pressButtonHandlers: (switchId) => ({
      onPointerDown: (event) => {
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // Capture is a convenience; the press still counts without it.
        }
        pointerPress(true, switchId)
      },
      onPointerUp: () => {
        pointerPress(false, switchId)
      },
      onPointerCancel: () => {
        pointerPress(false, switchId)
      },
      onLostPointerCapture: () => {
        pointerPress(false, switchId)
      },
    }),
  }
}

export function useSwitchController(
  mode: SwitchMode,
  clock: { now: () => number },
  options: SwitchControllerOptions,
): SwitchController {
  const [inputState, setInputState] = useState<InputState>(() =>
    createInitialInputState(mode),
  )
  const [engine] = useState(() => createEngine(mode, options.editingState))
  const { editingState, onPipelineResult } = options

  useEffect(() => {
    engine.setCallbacks(onPipelineResult, setInputState, clock)
  }, [engine, onPipelineResult, clock])

  // Runs after every render so a caller that keeps the old message (for example while the SOS prompt is open) wins over the core's own copy.
  useEffect(() => {
    engine.setEditingState(editingState)
  })

  useEffect(() => engine.attach(), [engine])

  // Release every held switch, then tell the core about the new mode.
  useEffect(() => {
    engine.changeMode(mode)
  }, [engine, mode])

  useFrameLoop(
    shouldRequestFrame(inputState.pendingPattern, inputState.heldSwitches.size),
    (atMs) => {
      engine.send({ kind: 'time-passed', atMs })
    },
    engine.clock,
  )

  const heldSwitches = useMemo<ReadonlySet<SwitchId>>(
    () => new Set(inputState.heldSwitches.keys()),
    [inputState.heldSwitches],
  )

  return {
    inputState,
    heldSwitches,
    pressButtonHandlers: engine.pressButtonHandlers,
    resetInput: engine.resetInput,
  }
}
