import { useEffect, useEffectEvent, useRef, type KeyboardEvent, type RefObject } from 'react'
import { announcementText } from '../../hooks/live-announcements'
import type { AlertAudioService } from '../../services/alert-audio-service'
import './LanternAlert.css'

export const LANTERN_ALERT_TITLE = 'SOS alert is on'
export const LANTERN_ALERT_HELP = 'Show this screen to a caregiver. This alert is only on this device.'
export const LANTERN_ALERT_DISMISS = 'Dismiss SOS alert'

export interface LanternAlertProps {
  /** Called when "Dismiss SOS alert" is activated. The parent removes the alert and keeps the message. */
  readonly onDismiss: () => void
  readonly announce: (text: string) => void
  readonly audio: AlertAudioService
  readonly calmMode: boolean
  readonly reducedMotion: boolean
  /** The Press_Button. It gets focus back right after the alert is dismissed. */
  readonly pressButtonRef?: RefObject<HTMLElement | null>
}

// Space is reserved for the switch, so a focused button must not act on it.
function blockSpace(event: KeyboardEvent<HTMLButtonElement>): void {
  if (event.key === ' ') event.preventDefault()
}

export function LanternAlert({
  onDismiss,
  announce,
  audio,
  calmMode,
  reducedMotion,
  pressButtonRef,
}: LanternAlertProps) {
  const dismissRef = useRef<HTMLButtonElement>(null)
  const announceOpen = useEffectEvent(() => {
    announce(announcementText({ kind: 'alert-on' }))
    if (!audio.isAvailable()) announce(announcementText({ kind: 'sound-unavailable' }))
  })

  useEffect(() => {
    dismissRef.current?.focus()
    audio.start()
    announceOpen()
    return () => audio.stop()
  }, [audio])

  function dismiss(): void {
    audio.stop()
    onDismiss()
    pressButtonRef?.current?.focus()
  }

  const steady = calmMode || reducedMotion
  const className = [
    'lantern-alert',
    calmMode ? 'lantern-alert--calm' : 'lantern-alert--halloween',
    steady ? 'lantern-alert--steady' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={className} role="alert">
      {calmMode ? null : <div className="lantern-alert__glow" aria-hidden="true" />}
      <div className="lantern-alert__content">
        <h2 className="lantern-alert__title">{LANTERN_ALERT_TITLE}</h2>
        <p className="lantern-alert__help">{LANTERN_ALERT_HELP}</p>
        <button
          type="button"
          className="lantern-alert__button pill pill--large"
          ref={dismissRef}
          onClick={dismiss}
          onKeyDown={blockSpace}
          onKeyUp={blockSpace}
        >
          {LANTERN_ALERT_DISMISS}
        </button>
      </div>
    </div>
  )
}
