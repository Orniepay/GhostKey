import type { KeyboardEvent } from 'react'
import type { SwitchId } from '../core/morse'
import { SWITCH_KEY_LABELS } from '../hooks/switch-key-mapping'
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

/** What each switch is called. The 3-switch letter switch says what it does: it ends the letter. */
const SWITCH_NAMES: Readonly<Record<SwitchId, string>> = {
  main: 'Switch',
  dot: 'Dot switch',
  dash: 'Dash switch',
  next: 'End letter switch',
}

/** The accessible name: the switch and the key that works the same way, like "Dot switch, or F key". */
const PRESS_BUTTON_NAMES: Readonly<Record<SwitchId, string>> = {
  main: `${SWITCH_NAMES.main}, or ${SWITCH_KEY_LABELS.main} key`,
  dot: `${SWITCH_NAMES.dot}, or ${SWITCH_KEY_LABELS.dot} key`,
  dash: `${SWITCH_NAMES.dash}, or ${SWITCH_KEY_LABELS.dash} key`,
  next: `${SWITCH_NAMES.next}, or ${SWITCH_KEY_LABELS.next} key`,
}

/** What the pill shows: a short verb and the keyboard key it answers to. */
const VISIBLE_LABELS: Readonly<Record<SwitchId, { readonly verb: string; readonly key: string }>> = {
  main: { verb: 'Hold', key: SWITCH_KEY_LABELS.main },
  dot: { verb: 'Dot', key: SWITCH_KEY_LABELS.dot },
  dash: { verb: 'Dash', key: SWITCH_KEY_LABELS.dash },
  next: { verb: 'End letter', key: SWITCH_KEY_LABELS.next },
}

/** The window-level switch controller owns Space, so the button must not click on it. */
function blockSpace(event: KeyboardEvent<HTMLButtonElement>): void {
  if (event.key === ' ') event.preventDefault()
}

export function PressButton({ switchId, handlers, held = false, onActivate }: PressButtonProps) {
  return (
    <button
      type="button"
      className="press-button"
      data-magnetic
      data-switch={switchId}
      data-held={held}
      aria-label={PRESS_BUTTON_NAMES[switchId]}
      onPointerDown={handlers.onPointerDown}
      onPointerUp={handlers.onPointerUp}
      onPointerCancel={handlers.onPointerCancel}
      onLostPointerCapture={handlers.onLostPointerCapture}
      onKeyDown={blockSpace}
      onKeyUp={blockSpace}
      onClick={onActivate}
    >
      <span className="press-button__verb" aria-hidden="true">
        {VISIBLE_LABELS[switchId].verb}
      </span>
      <span className="key-chip press-button__key" aria-hidden="true">
        {VISIBLE_LABELS[switchId].key}
      </span>
    </button>
  )
}
