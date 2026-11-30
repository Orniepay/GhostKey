import { useEffect, useEffectEvent, useRef, type KeyboardEvent, type RefObject } from 'react'
import { announcementText } from '../../hooks/live-announcements'
import './SosPrompt.css'

export const SOS_PROMPT_TITLE = 'Send SOS alert?'
export const SOS_PROMPT_HELP = 'Short press: send. Undo code: cancel.'

export interface SosPromptProps {
  /** Called when "Send alert" is activated. The parent opens the alert and sends a `mode-change`. */
  readonly onSend: () => void
  /** Called when "Cancel" is activated. The parent closes the prompt and sends a `mode-change`. */
  readonly onCancel: () => void
  readonly announce: (text: string) => void
  /** The Press_Button. It gets focus back right after the prompt is confirmed or cancelled. */
  readonly pressButtonRef?: RefObject<HTMLElement | null>
}

// Space is reserved for the switch, so a focused button must not act on it.
function blockSpace(event: KeyboardEvent<HTMLButtonElement>): void {
  if (event.key === ' ') event.preventDefault()
}

export function SosPrompt({ onSend, onCancel, announce, pressButtonRef }: SosPromptProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)

  const announceOpen = useEffectEvent(() => {
    announce(announcementText({ kind: 'sos-opened' }))
  })

  useEffect(() => {
    cancelRef.current?.focus()
    announceOpen()
  }, [])

  function finish(callback: () => void): void {
    callback()
    pressButtonRef?.current?.focus()
  }

  return (
    <div className="sos-overlay">
      <div
        className="sos-prompt glass"
        role="alertdialog"
        aria-labelledby="sos-prompt-title"
        aria-describedby="sos-prompt-help"
      >
        <h2 id="sos-prompt-title" className="sos-prompt__title">
          {SOS_PROMPT_TITLE}
        </h2>
        <p id="sos-prompt-help" className="sos-prompt__help">
          {SOS_PROMPT_HELP}
        </p>
        <div className="sos-prompt__buttons">
          <button
            type="button"
            className="sos-prompt__button pill pill--large pill--danger"
            onClick={() => finish(onSend)}
            onKeyDown={blockSpace}
            onKeyUp={blockSpace}
          >
            Send alert
          </button>
          <button
            type="button"
            className="sos-prompt__button pill pill--large"
            ref={cancelRef}
            onClick={() => finish(onCancel)}
            onKeyDown={blockSpace}
            onKeyUp={blockSpace}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
