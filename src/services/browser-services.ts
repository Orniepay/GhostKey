// Real browser versions of the speech and alert-tone services, used by the app.
// Both report "not available" instead of throwing when the browser lacks the feature.
import { createAlertAudioService, type AlertAudioService, type AudioContextLike } from './alert-audio-service'
import { createSpeechService, type SpeechService } from './speech-service'

type AudioContextConstructor = new () => AudioContextLike

export function createBrowserSpeechService(): SpeechService {
  const synth =
    typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : undefined
  return createSpeechService(synth)
}

function findAudioContextConstructor(): AudioContextConstructor | undefined {
  if (typeof window === 'undefined') return undefined
  const scope = window as unknown as {
    AudioContext?: AudioContextConstructor
    webkitAudioContext?: AudioContextConstructor
  }
  return scope.AudioContext ?? scope.webkitAudioContext
}

/** Creates the audio context only when the alert tone first starts, so the page makes no sound setup earlier. */
export function createBrowserAlertAudio(): AlertAudioService {
  const Constructor = findAudioContextConstructor()
  let inner: AlertAudioService | undefined
  return {
    start() {
      if (Constructor === undefined) return
      if (inner === undefined) {
        try {
          inner = createAlertAudioService(new Constructor())
        } catch {
          return
        }
      }
      inner.start()
    },
    stop() {
      inner?.stop()
    },
    isAvailable: () => Constructor !== undefined,
  }
}
