import type { KeyboardEvent } from 'react'
import type { SwitchId } from '../core/morse'
import type { PointerHandlers } from '../hooks/use-switch-controller'
import './PressButton.css'

export interface PressButtonProps {
  readonly switchId: SwitchId
  /** From `useSwitchController().pressButtonHandlers(switchId)`. */
  readonly handlers: PointerHandlers
  /** True while this switch is held. Shown as a pressed state. */
  readonly held?: boolean
  /** Runs for a click or the Enter key. Space never runs it. */
  readonly onActivate?: () => void
}

const PRESS_BUTTON_NAMES: Readonly<Record<SwitchId, string>> = {
  main: 'Switch, or Space key',
  dot: 'Dot switch, or J key',
  dash: 'Dash switch, or K key',
  next: 'Next switch, or L key',
}

/** What the button shows. The accessible name above is what screen readers read. */
const VISIBLE_LABELS: Readonly<Record<SwitchId, { readonly word: string; readonly key: string }>> = {
  main: { word: '', key: 'Space' },
  dot: { word: 'Dot', key: 'J' },
  dash: { word: 'Dash', key: 'K' },
  next: { word: 'Next', key: 'L' },
}

/** The window-level switch controller owns Space, so the button must not click on it. */
function blockSpace(event: KeyboardEvent<HTMLButtonElement>): void {
  if (event.key === ' ') event.preventDefault()
}

export function PressButton({ switchId, handlers, held = false, onActivate }: PressButtonProps) {
  const label = VISIBLE_LABELS[switchId]
  return (
    <button
      type="button"
      className="press-button"
      data-switch={switchId}
      data-held={held}
      data-magnetic=""
      aria-label={PRESS_BUTTON_NAMES[switchId]}
      onPointerDown={handlers.onPointerDown}
      onPointerUp={handlers.onPointerUp}
      onPointerCancel={handlers.onPointerCancel}
      onLostPointerCapture={handlers.onLostPointerCapture}
      onKeyDown={blockSpace}
      onKeyUp={blockSpace}
      onClick={onActivate}
    >
      <span className="press-button__face" aria-hidden="true">
        {label.word !== '' ? <span className="press-button__word">{label.word}</span> : null}
        <span className="press-button__key key-cap">{label.key}</span>
      </span>
    </button>
  )
}
