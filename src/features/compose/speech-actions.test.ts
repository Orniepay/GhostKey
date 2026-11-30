import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { resolveSpeakRequest } from './speech-actions'

describe('resolveSpeakRequest', () => {
  it('confirm with a message speaks it, records it, and clears the message', () => {
    expect(resolveSpeakRequest('hello', 'old', 'confirm')).toEqual({
      speak: 'hello',
      nothingToSayAgain: false,
      next: { message: '', lastSpokenMessage: 'hello' },
    })
  })

  it('confirm with an empty message repeats the last spoken message unchanged', () => {
    expect(resolveSpeakRequest('', 'old', 'confirm')).toEqual({
      speak: 'old',
      nothingToSayAgain: false,
      next: { message: '', lastSpokenMessage: 'old' },
    })
  })

  it('say again speaks the last spoken message and keeps the message', () => {
    expect(resolveSpeakRequest('typing', 'old', 'say-again')).toEqual({
      speak: 'old',
      nothingToSayAgain: false,
      next: { message: 'typing', lastSpokenMessage: 'old' },
    })
  })

  it('speaks nothing and reports it when there is nothing to say again', () => {
    for (const trigger of ['confirm', 'say-again'] as const) {
      const result = resolveSpeakRequest('', '', trigger)
      expect(result.speak).toBeNull()
      expect(result.nothingToSayAgain).toBe(true)
      expect(result.next).toEqual({ message: '', lastSpokenMessage: '' })
    }
  })

  it('say again with a message but no last spoken speaks nothing', () => {
    const result = resolveSpeakRequest('typing', '', 'say-again')
    expect(result.speak).toBeNull()
    expect(result.next).toEqual({ message: 'typing', lastSpokenMessage: '' })
  })
})

describe('resolveSpeakRequest properties', () => {
  // Feature: main-screen, Property 17: Confirming a non-empty message clears it and records it as last spoken; confirming an empty message replays the last spoken message unchanged
  // Validates: Requirements 12.2, 12.3, 12.4
  it('Property 17: confirming a non-empty message speaks it, clears it, and records it', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }),
        fc.string(),
        (message, lastSpoken) => {
          const result = resolveSpeakRequest(message, lastSpoken, 'confirm')
          expect(result.speak).toBe(message)
          expect(result.nothingToSayAgain).toBe(false)
          expect(result.next).toEqual({ message: '', lastSpokenMessage: message })
        },
      ),
      { numRuns: 100 },
    )
  })

  // Feature: main-screen, Property 17: Confirming a non-empty message clears it and records it as last spoken; confirming an empty message replays the last spoken message unchanged
  // Validates: Requirements 12.2, 12.3, 12.4
  it('Property 17: an empty confirm or say-again replays the last spoken message and changes nothing', () => {
    const replayCase = fc.oneof(
      fc.record({
        message: fc.constant(''),
        trigger: fc.constant<'confirm' | 'say-again'>('confirm'),
      }),
      fc.record({
        message: fc.string(),
        trigger: fc.constant<'confirm' | 'say-again'>('say-again'),
      }),
    )
    fc.assert(
      fc.property(replayCase, fc.string({ minLength: 1 }), ({ message, trigger }, lastSpoken) => {
        const result = resolveSpeakRequest(message, lastSpoken, trigger)
        expect(result.speak).toBe(lastSpoken)
        expect(result.nothingToSayAgain).toBe(false)
        expect(result.next).toEqual({ message, lastSpokenMessage: lastSpoken })
      }),
      { numRuns: 100 },
    )
  })
})
