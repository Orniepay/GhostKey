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
      <button type="button" className="say-again pill" data-magnetic onClick={handleClick}>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M11 5 6 9H3v6h3l5 4V5z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 5.5a9 9 0 0 1 0 13" />
        </svg>
        <span>Say it again</span>
      </button>
      {unavailable ? <p className="say-again__note">{SPEECH_UNAVAILABLE_TEXT}</p> : null}
    </>
  )
}
