import type { KeyboardEvent } from 'react'
import type { SwitchMode } from '../../core/morse'
import './SettingsPanel.css'

export const SAVE_FAILED_TEXT = 'This setting will not be remembered.'

export interface SettingsPanelProps {
  readonly calmMode: boolean
  readonly switchMode: SwitchMode
  readonly setCalmMode: (calmMode: boolean) => void
  readonly setSwitchMode: (switchMode: SwitchMode) => void
  readonly saveFailed: boolean
  readonly dismissSaveFailed: () => void
}

const MODE_OPTIONS: ReadonlyArray<{ readonly mode: SwitchMode; readonly label: string }> = [
  { mode: 'one-switch', label: '1-switch' },
  { mode: 'two-switch', label: '2-switch' },
  { mode: 'three-switch', label: '3-switch' },
]

/**
 * Controls activate with Enter or a pointer click, never with Space.
 * Enter is handled here so it works the same on buttons and radios.
 */
function activateOnEnterOnly(activate: () => void) {
  return {
    onKeyDown(event: KeyboardEvent<HTMLElement>): void {
      if (event.key === ' ') {
        event.preventDefault()
      } else if (event.key === 'Enter') {
        event.preventDefault()
        activate()
      }
    },
    onKeyUp(event: KeyboardEvent<HTMLElement>): void {
      if (event.key === ' ') event.preventDefault()
    },
  }
}

export function SettingsPanel({
  calmMode,
  switchMode,
  setCalmMode,
  setSwitchMode,
  saveFailed,
  dismissSaveFailed,
}: SettingsPanelProps) {
  return (
    <section className="settings-panel" aria-labelledby="settings-heading">
      <h2 id="settings-heading" className="settings-panel__heading">
        Settings
      </h2>

      <fieldset className="settings-panel__group">
        <legend className="settings-panel__legend">Switch mode</legend>
        <span className="settings-panel__segments">
          {MODE_OPTIONS.map(({ mode, label }) => (
            <label key={mode} className="settings-panel__option">
              <input
                type="radio"
                name="switch-mode"
                value={mode}
                checked={switchMode === mode}
                onChange={() => setSwitchMode(mode)}
                {...activateOnEnterOnly(() => setSwitchMode(mode))}
              />
              {label}
            </label>
          ))}
        </span>
      </fieldset>

      <button
        type="button"
        className="settings-panel__button settings-panel__toggle"
        data-magnetic=""
        aria-pressed={calmMode}
        onClick={() => setCalmMode(!calmMode)}
        {...activateOnEnterOnly(() => setCalmMode(!calmMode))}
      >
        <span className="settings-panel__track" aria-hidden="true">
          <span className="settings-panel__knob" />
        </span>
        Calm mode
      </button>

      {saveFailed ? (
        <div className="settings-panel__message glass" role="alert">
          <p className="settings-panel__message-text">{SAVE_FAILED_TEXT}</p>
          <button
            type="button"
            className="settings-panel__button"
            onClick={dismissSaveFailed}
            {...activateOnEnterOnly(dismissSaveFailed)}
          >
            Dismiss message
          </button>
        </div>
      ) : null}
    </section>
  )
}
