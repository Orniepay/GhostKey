import { useState } from 'react'
import { announcementText } from '../../hooks/live-announcements'
import type { SpeechErrorReason, SpeechService } from '../../services/speech-service'
import { resolveSpeakRequest } from './speech-actions'

export const SPEECH_UNAVAILABLE_TEXT = 'Speech is not available on this device'

export interface SayItAgainButtonProps {
  readonly speechService: SpeechService
  readonly message: string
  readonly lastSpokenMessage: string
  readonly announce: (text: string) => void
  /** Called when speech fails after it started. The parent restores the text only if the message is empty then. */
  readonly onRestoreIfEmpty: (spokenText: string) => void
}

export function SayItAgainButton({
  speechService,
  message,
  lastSpokenMessage,
  announce,
  onRestoreIfEmpty,
}: SayItAgainButtonProps) {
  const [unavailable, setUnavailable] = useState(false)

  function handleClick(): void {
    const request = resolveSpeakRequest(message, lastSpokenMessage, 'say-again')
    if (request.speak === null) {
      announce(announcementText({ kind: 'say-again-empty' }))
      return
    }
    if (!speechService.isAvailable()) {
      setUnavailable(true)
      return
    }
    const spoken = request.speak
    setUnavailable(false)
    speechService.speak(spoken, (reason: SpeechErrorReason) => {
      if (reason === 'cancelled') return
      announce(announcementText({ kind: 'speech-error' }))
      onRestoreIfEmpty(spoken)
    })
  }

  return (
    <>
      <button type="button" onClick={handleClick}>
        Say it again
      </button>
      {unavailable ? <p>{SPEECH_UNAVAILABLE_TEXT}</p> : null}
    </>
  )
}
