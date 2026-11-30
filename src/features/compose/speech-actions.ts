// Pure rules for what to speak and what the message state becomes.
// No React and no browser code.

export type SpeakTrigger = 'confirm' | 'say-again'

export interface SpeechState {
  readonly message: string
  readonly lastSpokenMessage: string
}

export interface SpeakRequest {
  /** Text to speak, or null when there is nothing to speak. */
  readonly speak: string | null
  /** True when the user asked to say again and there is nothing to say. */
  readonly nothingToSayAgain: boolean
  /** The state to use once speech has started. Equals the input state when nothing is spoken. */
  readonly next: SpeechState
}

export function resolveSpeakRequest(
  message: string,
  lastSpokenMessage: string,
  trigger: SpeakTrigger,
): SpeakRequest {
  const current: SpeechState = { message, lastSpokenMessage }

  if (trigger === 'confirm' && message.length > 0) {
    return {
      speak: message,
      nothingToSayAgain: false,
      next: { message: '', lastSpokenMessage: message },
    }
  }

  if (lastSpokenMessage.length > 0) {
    return { speak: lastSpokenMessage, nothingToSayAgain: false, next: current }
  }

  return { speak: null, nothingToSayAgain: true, next: current }
}
