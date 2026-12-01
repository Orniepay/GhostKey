import { useState } from 'react'
import { announcementText } from '../../hooks/live-announcements'
import type { SpeechErrorReason, SpeechService } from '../../services/speech-service'
import { resolveSpeakRequest } from './speech-actions'
import './SayItAgainButton.css'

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
      <button type="button" className="speech-button" data-magnetic="" onClick={handleClick}>
        <svg className="speech-button__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M4 9.5v5h3.6L12.5 19V5L7.6 9.5H4Z" />
          <path className="speech-button__wave" d="M15.6 8.6a5 5 0 0 1 0 6.8" />
          <path className="speech-button__wave" d="M18.2 6a8.6 8.6 0 0 1 0 12" />
        </svg>
        Say it again
      </button>
      {unavailable ? <p className="speech-button__note">{SPEECH_UNAVAILABLE_TEXT}</p> : null}
    </>
  )
}
