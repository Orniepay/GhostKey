import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { DecodeResult } from '../../core/morse'
import { sosTransition, type SosEvent, type UiMode } from './sos-state'

const undo: DecodeResult = { kind: 'action', action: 'undo' }
const others: readonly DecodeResult[] = [
  { kind: 'character', character: 'A' },
  { kind: 'action', action: 'space' },
  { kind: 'action', action: 'confirm' },
  { kind: 'action', action: 'sos' },
  { kind: 'invalid', pattern: '.-.-' },
]

describe('sosTransition from normal', () => {
  it('opens the prompt on the SOS code', () => {
    expect(sosTransition('normal', { kind: 'sos-code' })).toEqual({ uiMode: 'sos-prompt', messageMayChange: false })
  })

  it('stays normal for every other event and allows message changes', () => {
    const events: SosEvent[] = [
      { kind: 'dot-counted' },
      { kind: 'dash-counted' },
      { kind: 'decoded', result: undo },
      { kind: 'send-button' },
      { kind: 'cancel-button' },
      { kind: 'dismiss-button' },
    ]
    for (const event of events) {
      expect(sosTransition('normal', event)).toEqual({ uiMode: 'normal', messageMayChange: true })
    }
  })
})

describe('sosTransition from sos-prompt', () => {
  it('a counted dot confirms and opens the alert', () => {
    expect(sosTransition('sos-prompt', { kind: 'dot-counted' }).uiMode).toBe('lantern-alert')
  })

  it('the Send alert button opens the alert', () => {
    expect(sosTransition('sos-prompt', { kind: 'send-button' }).uiMode).toBe('lantern-alert')
  })

  it('a counted dash keeps the prompt open', () => {
    expect(sosTransition('sos-prompt', { kind: 'dash-counted' })).toEqual({
      uiMode: 'sos-prompt',
      messageMayChange: false,
    })
  })

  it('the undo code closes the prompt with no alert and no message change', () => {
    expect(sosTransition('sos-prompt', { kind: 'decoded', result: undo })).toEqual({
      uiMode: 'normal',
      messageMayChange: true,
    })
  })

  it('the Cancel button closes the prompt', () => {
    expect(sosTransition('sos-prompt', { kind: 'cancel-button' }).uiMode).toBe('normal')
  })

  it('any other decode result keeps the prompt open and the message locked', () => {
    for (const result of others) {
      expect(sosTransition('sos-prompt', { kind: 'decoded', result })).toEqual({
        uiMode: 'sos-prompt',
        messageMayChange: false,
      })
    }
  })

  it('has no time-based event, so the prompt only changes on a listed event', () => {
    expect(sosTransition('sos-prompt', { kind: 'dismiss-button' }).uiMode).toBe('sos-prompt')
  })
})

describe('sosTransition from lantern-alert', () => {
  it('the dismiss button and the undo code close it', () => {
    expect(sosTransition('lantern-alert', { kind: 'dismiss-button' }).uiMode).toBe('normal')
    expect(sosTransition('lantern-alert', { kind: 'decoded', result: undo }).uiMode).toBe('normal')
  })

  it('other input changes nothing and starts no second alert', () => {
    const events: SosEvent[] = [
      { kind: 'sos-code' },
      { kind: 'dot-counted' },
      { kind: 'dash-counted' },
      { kind: 'send-button' },
      { kind: 'cancel-button' },
      ...others.map((result): SosEvent => ({ kind: 'decoded', result })),
    ]
    const mode: UiMode = 'lantern-alert'
    for (const event of events) {
      expect(sosTransition(mode, event)).toEqual({ uiMode: 'lantern-alert', messageMayChange: false })
    }
  })
})

describe('SOS prompt properties', () => {
  const decodeResultArb: fc.Arbitrary<DecodeResult> = fc.oneof(
    fc.constantFrom('A', 'E', 'S', 'Y', 'N').map((character): DecodeResult => ({ kind: 'character', character })),
    fc.constantFrom('space', 'undo', 'confirm', 'sos').map((action): DecodeResult => ({ kind: 'action', action })),
    fc.constantFrom('.-.-', '------', '..--..-').map((pattern): DecodeResult => ({ kind: 'invalid', pattern })),
  )

  const eventArb: fc.Arbitrary<SosEvent> = fc.oneof(
    fc.constant<SosEvent>({ kind: 'sos-code' }),
    fc.constant<SosEvent>({ kind: 'dot-counted' }),
    fc.constant<SosEvent>({ kind: 'dash-counted' }),
    fc.constant<SosEvent>({ kind: 'send-button' }),
    fc.constant<SosEvent>({ kind: 'cancel-button' }),
    fc.constant<SosEvent>({ kind: 'dismiss-button' }),
    decodeResultArb.map((result): SosEvent => ({ kind: 'decoded', result })),
  )

  function isConfirm(event: SosEvent): boolean {
    return event.kind === 'dot-counted' || event.kind === 'send-button'
  }

  function isUndoOrCancel(event: SosEvent): boolean {
    return (
      event.kind === 'cancel-button' ||
      (event.kind === 'decoded' && event.result.kind === 'action' && event.result.action === 'undo')
    )
  }

  // Feature: main-screen, Property 18: While the SOS prompt is open, only a confirming dot or the undo action changes prompt or message state
  // Validates: Requirements 13.2, 13.3, 13.4, 13.5
  it('Property 18: only a confirming dot or the undo action leaves the open prompt', () => {
    fc.assert(
      fc.property(eventArb, (event) => {
        const out = sosTransition('sos-prompt', event)
        if (isConfirm(event)) {
          expect(out).toEqual({ uiMode: 'lantern-alert', messageMayChange: false })
        } else if (isUndoOrCancel(event)) {
          expect(out).toEqual({ uiMode: 'normal', messageMayChange: true })
        } else {
          expect(out).toEqual({ uiMode: 'sos-prompt', messageMayChange: false })
        }
      }),
      { numRuns: 100 },
    )
  })

  // Feature: main-screen, Property 18: While the SOS prompt is open, only a confirming dot or the undo action changes prompt or message state
  // Validates: Requirements 13.2, 13.3, 13.4, 13.5
  it('Property 18: any run of non-leaving events keeps the prompt open and the message locked', () => {
    fc.assert(
      fc.property(
        fc.array(eventArb.filter((e) => !isConfirm(e) && !isUndoOrCancel(e)), { maxLength: 50 }),
        (events) => {
          let mode: UiMode = 'sos-prompt'
          for (const event of events) {
            const out = sosTransition(mode, event)
            expect(out.uiMode).toBe('sos-prompt')
            expect(out.messageMayChange).toBe(false)
            mode = out.uiMode
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})

describe('Lantern alert properties', () => {
  const decodeResultArb: fc.Arbitrary<DecodeResult> = fc.oneof(
    fc.constantFrom('A', 'E', 'S', 'Y', 'N').map((character): DecodeResult => ({ kind: 'character', character })),
    fc.constantFrom('space', 'undo', 'confirm', 'sos').map((action): DecodeResult => ({ kind: 'action', action })),
    fc.constantFrom('.-.-', '------', '..--..-').map((pattern): DecodeResult => ({ kind: 'invalid', pattern })),
  )

  const eventArb: fc.Arbitrary<SosEvent> = fc.oneof(
    fc.constant<SosEvent>({ kind: 'sos-code' }),
    fc.constant<SosEvent>({ kind: 'dot-counted' }),
    fc.constant<SosEvent>({ kind: 'dash-counted' }),
    fc.constant<SosEvent>({ kind: 'send-button' }),
    fc.constant<SosEvent>({ kind: 'cancel-button' }),
    fc.constant<SosEvent>({ kind: 'dismiss-button' }),
    decodeResultArb.map((result): SosEvent => ({ kind: 'decoded', result })),
  )

  function isDismiss(event: SosEvent): boolean {
    return (
      event.kind === 'dismiss-button' ||
      (event.kind === 'decoded' && event.result.kind === 'action' && event.result.action === 'undo')
    )
  }

  // Feature: main-screen, Property 19: While the Lantern_Alert is shown, only the dismiss action (button or undo) changes its state, and the message never changes
  // Validates: Requirements 14.14, 14.17
  it('Property 19: only the dismiss button or the undo code leaves the alert', () => {
    fc.assert(
      fc.property(eventArb, (event) => {
        const out = sosTransition('lantern-alert', event)
        if (isDismiss(event)) {
          expect(out).toEqual({ uiMode: 'normal', messageMayChange: true })
        } else {
          expect(out).toEqual({ uiMode: 'lantern-alert', messageMayChange: false })
        }
      }),
      { numRuns: 100 },
    )
  })

  // Feature: main-screen, Property 19: While the Lantern_Alert is shown, only the dismiss action (button or undo) changes its state, and the message never changes
  // Validates: Requirements 14.14, 14.17
  it('Property 19: any run of non-dismiss events keeps the alert shown and the message locked', () => {
    fc.assert(
      fc.property(fc.array(eventArb.filter((e) => !isDismiss(e)), { maxLength: 50 }), (events) => {
        let mode: UiMode = 'lantern-alert'
        for (const event of events) {
          const out = sosTransition(mode, event)
          expect(out.uiMode).toBe('lantern-alert')
          expect(out.messageMayChange).toBe(false)
          mode = out.uiMode
        }
      }),
      { numRuns: 100 },
    )
  })
})
