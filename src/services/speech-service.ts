// Wraps the browser's speechSynthesis. No network, no paid service.

export type SpeechErrorReason = 'cancelled' | 'error'

export interface SpeechService {
  speak(text: string, onError: (reason: SpeechErrorReason) => void): void
  cancel(): void
  isAvailable(): boolean
}

function mapError(error: string | undefined): SpeechErrorReason {
  return error === 'canceled' || error === 'interrupted' ? 'cancelled' : 'error'
}

function createUtterance(text: string): SpeechSynthesisUtterance {
  if (typeof SpeechSynthesisUtterance === 'function') {
    return new SpeechSynthesisUtterance(text)
  }
  // Environments without the constructor (tests): a plain object with the same fields used here.
  const plain = { text, onend: null, onerror: null }
  return plain as unknown as SpeechSynthesisUtterance
}

export function createSpeechService(synth: SpeechSynthesis | undefined): SpeechService {
  function cancel(): void {
    synth?.cancel()
  }

  return {
    speak(text, onError) {
      if (synth === undefined) return
      synth.cancel()
      const utterance = createUtterance(text)
      utterance.onerror = (event) => {
        onError(mapError(event.error))
      }
      synth.speak(utterance)
    },
    cancel,
    isAvailable: () => synth !== undefined,
  }
}
