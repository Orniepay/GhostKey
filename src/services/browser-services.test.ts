import { describe, expect, it } from 'vitest'
import { createBrowserAlertAudio, createBrowserSpeechService } from './browser-services'

describe('browser services without browser features', () => {
  it('reports speech as not available and does not throw', () => {
    const service = createBrowserSpeechService()
    expect(service.isAvailable()).toBe(false)
    expect(() => service.speak('hello', () => undefined)).not.toThrow()
  })

  it('reports the alert tone as not available and does not throw', () => {
    const audio = createBrowserAlertAudio()
    expect(audio.isAvailable()).toBe(false)
    expect(() => {
      audio.start()
      audio.stop()
    }).not.toThrow()
  })
})
