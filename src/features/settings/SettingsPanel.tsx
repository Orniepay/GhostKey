import type { CSSProperties, KeyboardEvent } from 'react'
import type { SwitchMode } from '../../core/morse'
import './SettingsPanel.css'

export const SAVE_FAILED_TEXT = 'This setting will not be remembered.'

/** The two looks. The mode button always shows the one you would switch to. */
export const CALM_MODE_LABEL = 'Calm mode'
export const KIROWEEN_MODE_LABEL = 'Kiroween mode'

export interface SettingsPanelProps {
  readonly calmMode: boolean
  readonly switchMode: SwitchMode
  readonly setCalmMode: (calmMode: boolean) => void
  readonly setSwitchMode: (switchMode: SwitchMode) => void
  readonly saveFailed: boolean
  readonly dismissSaveFailed: () => void
}

const MODE_OPTIONS: ReadonlyArray<{
  readonly mode: SwitchMode
  /** The accessible name. */
  readonly label: string
  /** What the segmented control shows. */
  readonly short: string
}> = [
  { mode: 'one-switch', label: '1-switch', short: '1' },
  { mode: 'two-switch', label: '2-switch', short: '2' },
  { mode: 'three-switch', label: '3-switch', short: '3' },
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

function MoonIcon() {
  return (
    <svg
      className="settings-panel__icon"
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
      <path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.6 6.6 0 0 0 10.7 10.7z" />
    </svg>
  )
}

/** A small pumpkin, shown on the button that switches back to Kiroween mode. */
function PumpkinIcon() {
  return (
    <svg
      className="settings-panel__icon"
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
      <path d="M12 7c0-1.7.7-2.9 2.2-3.5" />
      <path d="M12 7.2c-1.9-1.3-5.2-1.2-7 1.1-2.4 3-1.7 9 1.6 11 1.8 1.1 3.9 1 5.4-.1 1.5 1.1 3.6 1.2 5.4.1 3.3-2 4-8 1.6-11-1.8-2.3-5.1-2.4-7-1.1z" />
      <path d="M12 7.2v12.6" />
    </svg>
  )
}

/** Mode switch, the Calm or Kiroween mode button, and the "not remembered" message. It sits in the top bar. */
export function SettingsPanel({
  calmMode,
  switchMode,
  setCalmMode,
  setSwitchMode,
  saveFailed,
  dismissSaveFailed,
}: SettingsPanelProps) {
  const activeIndex = Math.max(
    0,
    MODE_OPTIONS.findIndex((option) => option.mode === switchMode),
  )
  const otherMode = calmMode ? KIROWEEN_MODE_LABEL : CALM_MODE_LABEL

  return (
    <section className="settings-panel" aria-labelledby="settings-heading">
      <h2 id="settings-heading" className="sr-only">
        Settings
      </h2>
      <fieldset className="settings-panel__group segmented" data-magnetic>
        <legend className="sr-only">Switch mode</legend>
        <div className="segmented__options" style={{ '--seg-index': activeIndex } as CSSProperties}>
          <span className="segmented__pill" aria-hidden="true" />
          {MODE_OPTIONS.map(({ mode, label, short }) => (
            <label key={mode} className="segmented__option settings-panel__option">
              <input
                className="segmented__input"
                type="radio"
                name="switch-mode"
                value={mode}
                checked={switchMode === mode}
                onChange={() => setSwitchMode(mode)}
                {...activateOnEnterOnly(() => setSwitchMode(mode))}
              />
              <span className="segmented__text" aria-hidden="true">
                {short}
              </span>
              <span className="sr-only">{label}</span>
            </label>
          ))}
        </div>
        <span className="segmented__caption" aria-hidden="true">
          switch
        </span>
      </fieldset>
      {/* The button names the look you would switch to, so it flips: Calm mode in Kiroween mode, Kiroween mode in Calm mode. */}
      <button
        type="button"
        className="settings-panel__button mode-switch pill"
        data-magnetic
        aria-label={`Switch to ${otherMode}`}
        onClick={() => setCalmMode(!calmMode)}
        {...activateOnEnterOnly(() => setCalmMode(!calmMode))}
      >
        {calmMode ? <PumpkinIcon /> : <MoonIcon />}
        <span>{otherMode}</span>
      </button>
      {saveFailed ? (
        <div className="settings-panel__message glass" role="alert">
          <p className="settings-panel__message-text">{SAVE_FAILED_TEXT}</p>
          <button
            type="button"
            className="settings-panel__button pill"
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
