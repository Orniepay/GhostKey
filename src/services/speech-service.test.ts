import { describe, expect, it } from 'vitest'
import { createFakeSpeechSynthesis } from '../test-support/fakes'
import { createSpeechService, type SpeechErrorReason } from './speech-service'

function setup() {
  const fake = createFakeSpeechSynthesis()
  const service = createSpeechService(fake as unknown as SpeechSynthesis)
  const errors: SpeechErrorReason[] = []
  const onError = (reason: SpeechErrorReason) => {
    errors.push(reason)
  }
  return { fake, service, errors, onError }
}

describe('speech-service', () => {
  it('cancels before every speak', () => {
    const { fake, service, onError } = setup()
    service.speak('hello', onError)
    service.speak('again', onError)
    expect(fake.calls).toEqual(['cancel', 'speak', 'cancel', 'speak'])
  })

  it('gives the utterance the exact text', () => {
    const { fake, service, onError } = setup()
    const text = '  Yes, please — water.  '
    service.speak(text, onError)
    expect(fake.spoken[0]?.text).toBe(text)
  })

  it('reports unavailable and does nothing when synth is undefined', () => {
    const service = createSpeechService(undefined)
    const errors: SpeechErrorReason[] = []
    expect(service.isAvailable()).toBe(false)
    expect(() => {
      service.speak('hi', (r) => errors.push(r))
      service.cancel()
    }).not.toThrow()
    expect(errors).toEqual([])
  })

  it('is available with a synth', () => {
    expect(setup().service.isAvailable()).toBe(true)
  })

  it('cancel() calls synth.cancel', () => {
    const { fake, service } = setup()
    service.cancel()
    expect(fake.cancelCount).toBe(1)
  })

  it('maps canceled and interrupted to cancelled', () => {
    const { fake, service, errors, onError } = setup()
    service.speak('a', onError)
    fake.fireError('canceled')
    fake.fireError('interrupted')
    expect(errors).toEqual(['cancelled', 'cancelled'])
  })

  it('maps any other error to error', () => {
    const { fake, service, errors, onError } = setup()
    service.speak('a', onError)
    fake.fireError('synthesis-failed')
    fake.fireError('audio-busy')
    expect(errors).toEqual(['error', 'error'])
  })

  it('a second speak supersedes the first without reporting error', () => {
    const { fake, service, errors, onError } = setup()
    service.speak('first', onError)
    service.speak('second', onError)
    fake.fireError('canceled', 0)
    expect(errors).not.toContain('error')
    expect(fake.spoken.map((u) => u.text)).toEqual(['first', 'second'])
  })
})
