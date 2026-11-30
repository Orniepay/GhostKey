import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import * as barrel from './index'
import { applyInputEvent, type PipelineResult } from './input-pipeline'
import { applyDecodeResult, EMPTY_EDITING_STATE } from './message-editor'
import { decodePattern } from './morse-decoder'
import { lookupCharacter } from './morse-table'
import type { EditingState } from './morse-types'
import {
  calibratedInputState,
  editingState as editingStateArb,
  eventSequenceFor,
  supportedCharacter,
  switchMode,
} from './morse-test-arbitraries'
import {
  createInitialInputState,
  transition,
  type InputEvent,
  type InputState,
  type SwitchId,
} from './switch-input'

// Validates: Requirements 2.5, 2.6, 2.12, 11.2, 11.3, 11.4, 11.5, 11.10, 18.1

interface Run {
  readonly input: InputState
  readonly editing: EditingState
  readonly last: PipelineResult
  readonly clock: number
}

/** Three-switch mode: no letter timing, so letters end when 'next' is pressed. */
function start(): Run {
  const input = createInitialInputState('three-switch')
  const last = applyInputEvent(input, EMPTY_EDITING_STATE, { kind: 'mode-change', mode: 'three-switch' })
  return { input, editing: EMPTY_EDITING_STATE, last, clock: 1000 }
}

function step(run: Run, event: InputEvent): Run {
  const last = applyInputEvent(run.input, run.editing, event)
  return { input: last.inputState, editing: last.editingState, last, clock: run.clock }
}

function tap(run: Run, switchId: SwitchId): Run {
  const t = run.clock
  const started = step(run, { kind: 'press-start', switchId, atMs: t })
  const ended = step(started, { kind: 'press-end', switchId, atMs: t + 100 })
  return { ...ended, clock: t + 200 }
}

/** Enters a pattern like '.-' and ends the letter. */
function enter(run: Run, pattern: string): Run {
  let current = run
  for (const symbol of pattern) {
    current = tap(current, symbol === '.' ? 'dot' : 'dash')
  }
  return tap(current, 'next')
}

describe('applyInputEvent', () => {
  it('leaves editingState reference-equal when no letter finished', () => {
    const run = start()
    const result = applyInputEvent(run.input, run.editing, {
      kind: 'press-start',
      switchId: 'dot',
      atMs: 1000,
    })
    expect(result.finishedPattern).toBeNull()
    expect(result.editingState).toBe(run.editing)
    expect(result.decodedResult).toBeNull()
    expect(result.event).toBeNull()
  })

  it('appends the character when a letter finishes', () => {
    const run = enter(start(), '.-')
    expect(run.last.finishedPattern).toBe('.-')
    expect(run.last.decodedResult).toEqual({ kind: 'character', character: 'A' })
    expect(run.editing.text).toBe('A')
    expect(run.last.event).toBeNull()
  })

  it('adds a space for the space code', () => {
    const run = enter(enter(start(), '.'), '..--')
    expect(run.editing.text).toBe('E ')
  })

  it('removes the last letter for the undo code', () => {
    const run = enter(enter(start(), '.'), '----')
    expect(run.editing.text).toBe('')
  })

  it('gives a confirm event for the confirm code', () => {
    const run = enter(start(), '.-.-')
    expect(run.last.event).toEqual({ kind: 'confirm' })
  })

  it('gives an sos event for the SOS code', () => {
    const run = enter(start(), '...---...')
    expect(run.last.event).toEqual({ kind: 'sos' })
  })

  it('keeps the text and reports invalid for an unknown pattern', () => {
    const before = enter(start(), '.')
    const run = enter(before, '......')
    expect(run.last.decodedResult).toEqual({ kind: 'invalid', pattern: '......' })
    expect(run.last.event).toEqual({ kind: 'invalid', pattern: '......' })
    expect(run.editing.text).toBe(before.editing.text)
  })

  it('passes time-passed and mode-change through to the core transition', () => {
    const run = start()
    const events: InputEvent[] = [
      { kind: 'time-passed', atMs: 5000 },
      { kind: 'mode-change', mode: 'one-switch' },
    ]
    for (const event of events) {
      const result = applyInputEvent(run.input, run.editing, event)
      const direct = transition(run.input, event)
      expect(result.inputState).toEqual(direct.state)
      expect(result.finishedPattern).toBe(direct.finishedPattern)
      expect(result.editingState).toBe(run.editing)
    }
    expect(applyInputEvent(run.input, run.editing, events[1]).inputState.mode).toBe('one-switch')
  })

  it('passes recalibrationFlag through unchanged', () => {
    let input = createInitialInputState('one-switch')
    for (let i = 0; i < 40; i += 1) {
      const t = i * 1000
      const events: InputEvent[] = [
        { kind: 'press-start', switchId: 'main', atMs: t },
        { kind: 'press-end', switchId: 'main', atMs: t + 100 },
      ]
      for (const event of events) {
        const result = applyInputEvent(input, EMPTY_EDITING_STATE, event)
        expect(result.recalibrationFlag).toBe(transition(input, event).recalibrationFlag)
        input = result.inputState
      }
    }
  })

  it('is exported from the barrel', () => {
    expect(barrel.applyInputEvent).toBe(applyInputEvent)
  })
})

// Feature: main-screen, Property 4: The Core_Pipeline decodes and applies exactly once per non-null finished pattern, and never otherwise
// Validates: Requirements 2.5, 2.6
describe('Property 4: decode and apply once per finished pattern', () => {
  const startState = fc.oneof(
    switchMode.map((mode) => createInitialInputState(mode)),
    calibratedInputState,
  )
  const scenario = fc
    .tuple(startState, editingStateArb)
    .chain(([input, editing]) =>
      eventSequenceFor(input.mode).map((events) => ({ input, editing, events })),
    )

  it('matches transition, decodePattern and applyDecodeResult called directly', () => {
    let finishedCount = 0
    let unfinishedCount = 0
    fc.assert(
      fc.property(scenario, switchMode, ({ input, editing, events }, otherMode) => {
        let inputState = input
        let editingState = editing
        const all: InputEvent[] = [...events, { kind: 'mode-change', mode: otherMode }]
        for (const event of all) {
          const out = transition(inputState, event)
          const result = applyInputEvent(inputState, editingState, event)
          expect(result.inputState).toEqual(out.state)
          expect(result.finishedPattern).toBe(out.finishedPattern)
          if (out.finishedPattern !== null) {
            finishedCount += 1
            const decoded = decodePattern(out.finishedPattern)
            const applied = applyDecodeResult(editingState, decoded)
            expect(result.decodedResult).toEqual(decoded)
            expect(result.editingState).toEqual(applied.state)
            expect(result.event).toEqual(applied.event)
          } else {
            unfinishedCount += 1
            expect(result.decodedResult).toBeNull()
            expect(result.event).toBeNull()
            expect(result.editingState).toBe(editingState)
          }
          inputState = result.inputState
          editingState = result.editingState
        }
      }),
      { numRuns: 200 },
    )
    expect(finishedCount).toBeGreaterThan(0)
    expect(unfinishedCount).toBeGreaterThan(0)
  })
})
// Feature: main-screen, Property 6: The Core_Pipeline wrapper agrees with calling the core functions directly
// Validates: Requirements 2.12, 11.7, 11.9, 11.10
describe('Property 6: wrapper agrees with direct core calls', () => {
  const startState = fc.oneof(
    switchMode.map((mode) => createInitialInputState(mode)),
    calibratedInputState,
  )
  const scenario = fc
    .tuple(startState, editingStateArb)
    .chain(([input, editing]) =>
      eventSequenceFor(input.mode).map((events) => ({ input, editing, events })),
    )

  it('gives the same final text when folding event sequences both ways', () => {
    fc.assert(
      fc.property(scenario, ({ input, editing, events }) => {
        let wrappedInput = input
        let wrappedEditing = editing
        let directInput = input
        let directEditing = editing
        for (const event of events) {
          const wrapped = applyInputEvent(wrappedInput, wrappedEditing, event)
          wrappedInput = wrapped.inputState
          wrappedEditing = wrapped.editingState

          const out = transition(directInput, event)
          directInput = out.state
          if (out.finishedPattern !== null) {
            directEditing = applyDecodeResult(directEditing, decodePattern(out.finishedPattern)).state
          }
        }
        expect(wrappedEditing.text).toBe(directEditing.text)
        expect(wrappedEditing).toEqual(directEditing)
      }),
      { numRuns: 200 },
    )
  })

  it('returns to the earlier text when a supported character is added and then undone', () => {
    const prefix = fc.array(supportedCharacter, { maxLength: 4 })
    fc.assert(
      fc.property(prefix, supportedCharacter, (chars, added) => {
        let run = start()
        for (const c of chars) {
          const code = lookupCharacter(c)
          if (code === undefined) throw new Error(`no code for ${c}`)
          run = enter(run, code)
        }
        const before = run.editing.text
        const addedCode = lookupCharacter(added)
        if (addedCode === undefined) throw new Error(`no code for ${added}`)
        const withChar = enter(run, addedCode)
        expect(withChar.editing.text).toBe(before + added)
        const undone = enter(withChar, '----')
        expect(undone.editing.text).toBe(before)
      }),
      { numRuns: 100 },
    )
  })
})
