import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  EMPTY_EDITING_STATE,
  createInitialInputState,
  type DecodeResult,
  type EditingState,
  type InputState,
  type PipelineResult,
} from './core/morse'
import ghostBodyImage from './assets/icons/ghost-body.png'
import ghostFaceImage from './assets/icons/ghost-face.svg'
import sceneImage from './assets/scenes/halloween-background.png'
import { LiveRegion } from './components/LiveRegion'
import { SayItAgainButton, SPEECH_UNAVAILABLE_TEXT } from './features/compose/SayItAgainButton'
import { MessageArea } from './features/compose/MessageArea'
import { resolveSpeakRequest } from './features/compose/speech-actions'
import { InputArea } from './features/input/InputArea'
import { SettingsPanel } from './features/settings/SettingsPanel'
import { LanternAlert } from './features/sos/LanternAlert'
import { SosPrompt } from './features/sos/SosPrompt'
import { sosTransition, type UiMode } from './features/sos/sos-state'
import { announcementText, pressAnnouncementEvent } from './hooks/live-announcements'
import { useLiveAnnouncer } from './hooks/use-live-announcer'
import { usePointerEffects } from './hooks/use-pointer-effects'
import { useReducedMotion } from './hooks/use-reduced-motion'
import { useSettings } from './hooks/use-settings'
import { useSwitchController } from './hooks/use-switch-controller'
import type { AlertAudioService } from './services/alert-audio-service'
import { createBrowserAlertAudio, createBrowserSpeechService } from './services/browser-services'
import { now } from './services/clock'
import type { MatchMediaFn } from './services/match-media-service'
import type { StorageLike } from './services/settings-store'
import type { SpeechService } from './services/speech-service'
import './App.css'

export interface AppProps {
  /** Services can be replaced in tests. They default to the real browser ones. */
  readonly speechService?: SpeechService
  readonly audio?: AlertAudioService
  readonly clock?: { now: () => number }
  readonly storage?: StorageLike | null
  readonly matchMedia?: MatchMediaFn
}

interface Screen {
  readonly editing: EditingState
  /** One entry per finished pattern, oldest first. Undo removes the newest. */
  readonly finished: readonly DecodeResult[]
  readonly lastSpoken: string
  readonly uiMode: UiMode
  readonly speechUnavailable: boolean
}

const INITIAL_SCREEN: Screen = {
  editing: EMPTY_EDITING_STATE,
  finished: [],
  lastSpoken: '',
  uiMode: 'normal',
  speechUnavailable: false,
}

const systemClock = { now }

export function App({
  speechService: speechServiceProp,
  audio: audioProp,
  clock = systemClock,
  storage,
  matchMedia,
}: AppProps) {
  const settings = useSettings(storage)
  const reducedMotion = useReducedMotion(matchMedia)
  // Lantern light, glass spotlight, and magnetic buttons. Look only; off in Calm mode and with reduced motion.
  usePointerEffects(!settings.calmMode && !reducedMotion)
  const { message: liveMessage, announce } = useLiveAnnouncer()
  const speechService = useMemo(() => speechServiceProp ?? createBrowserSpeechService(), [speechServiceProp])
  const audio = useMemo(() => audioProp ?? createBrowserAlertAudio(), [audioProp])

  const [screen, setScreen] = useState<Screen>(INITIAL_SCREEN)
  const screenRef = useRef<Screen>(INITIAL_SCREEN)
  const commit = useCallback((next: Screen): void => {
    screenRef.current = next
    setScreen(next)
  }, [])

  const inputBeforeRef = useRef<InputState>(createInitialInputState(settings.switchMode))
  const suppressRef = useRef(false)

  const speak = useCallback(
    (text: string): void => {
      speechService.speak(text, (reason) => {
        if (reason === 'cancelled') return
        announce(announcementText({ kind: 'speech-error' }))
        const current = screenRef.current
        if (current.editing.text === '') {
          commit({ ...current, editing: { text, consecutiveUndos: 0 } })
        }
      })
    },
    [speechService, announce, commit],
  )

  const handleResult = useCallback(
    (result: PipelineResult): void => {
      const before = inputBeforeRef.current
      inputBeforeRef.current = result.inputState
      if (suppressRef.current) return
      const screenNow = screenRef.current

      // Which press ended in this step, and what it added to the pattern.
      let pressed: 'dot' | 'dash' | 'ignored' | null = null
      for (const switchId of before.heldSwitches.keys()) {
        if (result.inputState.heldSwitches.has(switchId)) continue
        const event = pressAnnouncementEvent(
          before,
          { kind: 'press-end', switchId, atMs: 0 },
          {
            state: result.inputState,
            finishedPattern: result.finishedPattern,
            recalibrationFlag: result.recalibrationFlag,
          },
        )
        if (event !== null && event.kind === 'press-result') {
          pressed = event.result
          announce(announcementText(event))
        }
      }

      const decoded = result.decodedResult

      // While the SOS prompt or alert is open the message and tape never change.
      if (screenNow.uiMode !== 'normal') {
        let next: UiMode = screenNow.uiMode
        if (pressed === 'dot') next = sosTransition(next, { kind: 'dot-counted' }).uiMode
        else if (pressed === 'dash') next = sosTransition(next, { kind: 'dash-counted' }).uiMode
        if (decoded !== null) next = sosTransition(next, { kind: 'decoded', result: decoded }).uiMode
        if (next !== screenNow.uiMode) {
          if (screenNow.uiMode === 'lantern-alert') announce(announcementText({ kind: 'alert-dismissed' }))
          commit({ ...screenNow, uiMode: next })
        }
        return
      }

      if (decoded === null) return

      let editing = result.editingState
      let finished: readonly DecodeResult[]
      if (decoded.kind === 'action' && decoded.action === 'undo') {
        finished = screenNow.finished.slice(0, -1)
      } else {
        finished = [...screenNow.finished, decoded]
      }
      let uiMode: UiMode = screenNow.uiMode
      let lastSpoken = screenNow.lastSpoken
      let speechUnavailable = screenNow.speechUnavailable

      if (decoded.kind === 'character') {
        announce(announcementText({ kind: 'letter', character: decoded.character }))
      } else if (decoded.kind === 'invalid') {
        announce(announcementText({ kind: 'invalid' }))
      } else if (decoded.action === 'space' || decoded.action === 'undo') {
        announce(announcementText({ kind: 'action', action: decoded.action }))
      }

      if (result.event?.kind === 'sos') {
        uiMode = sosTransition('normal', { kind: 'sos-code' }).uiMode
      } else if (result.event?.kind === 'confirm') {
        const request = resolveSpeakRequest(editing.text, lastSpoken, 'confirm')
        if (request.speak === null) {
          announce(announcementText({ kind: 'action', action: 'speak-nothing' }))
        } else if (!speechService.isAvailable()) {
          speechUnavailable = true
        } else {
          speak(request.speak)
          speechUnavailable = false
          editing = { ...editing, text: request.next.message }
          lastSpoken = request.next.lastSpokenMessage
          announce(announcementText({ kind: 'action', action: 'confirm' }))
        }
      }

      commit({ editing, finished, lastSpoken, uiMode, speechUnavailable })
    },
    [announce, commit, speak, speechService],
  )

  const controller = useSwitchController(settings.switchMode, clock, {
    editingState: screen.editing,
    onPipelineResult: handleResult,
  })
  const { resetInput } = controller

  // Opening or closing the prompt or alert clears the pending pattern and held switches.
  const previousUiMode = useRef<UiMode>(screen.uiMode)
  useEffect(() => {
    if (previousUiMode.current === screen.uiMode) return
    previousUiMode.current = screen.uiMode
    suppressRef.current = true
    try {
      resetInput()
    } finally {
      suppressRef.current = false
    }
  }, [screen.uiMode, resetInput])

  // Halloween or Calm look, set on the root element before the first paint.
  const theme = settings.calmMode ? 'calm' : 'halloween'
  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    document.documentElement.setAttribute('lang', 'en')
  }, [theme])

  // The Press_Button gets focus back after the prompt or alert closes.
  const pressButtonRef = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current(): HTMLElement | null {
        return document.querySelector<HTMLElement>('.press-button')
      },
      set current(_value: HTMLElement | null) {
        // Read-only: the button is found in the page.
      },
    }),
    [],
  )

  function changeUiMode(event: 'send-button' | 'cancel-button' | 'dismiss-button'): void {
    const current = screenRef.current
    const next = sosTransition(current.uiMode, { kind: event }).uiMode
    if (next === current.uiMode) return
    if (current.uiMode === 'lantern-alert') announce(announcementText({ kind: 'alert-dismissed' }))
    commit({ ...current, uiMode: next })
  }

  const restoreIfEmpty = useCallback(
    (spoken: string): void => {
      const current = screenRef.current
      if (current.editing.text === '') commit({ ...current, editing: { text: spoken, consecutiveUndos: 0 } })
    },
    [commit],
  )

  return (
    <div className="app" data-calm={settings.calmMode}>
      {settings.calmMode ? null : <img className="app__scene" src={sceneImage} alt="" />}
      {settings.calmMode ? null : (
        <div className="app__ambient" aria-hidden="true">
          <div className="app__shade" />
          <div className="app__fog" />
          <div className="app__lantern" />
        </div>
      )}
      <header className="app__header glass">
        <span className="app__brand">
          <span className="app__brand-mark" aria-hidden="true">
            <img src={ghostBodyImage} alt="" />
            <img src={ghostFaceImage} alt="" />
          </span>
          <h1 className="app__title">Ghost Key</h1>
        </span>
        <SettingsPanel
          calmMode={settings.calmMode}
          switchMode={settings.switchMode}
          setCalmMode={settings.setCalmMode}
          setSwitchMode={settings.setSwitchMode}
          saveFailed={settings.saveFailed}
          dismissSaveFailed={settings.dismissSaveFailed}
        />
      </header>
      <main className="app__main">
        <MessageArea text={screen.editing.text} />
        <section className="app__speech" aria-label="Speech">
          <SayItAgainButton
            speechService={speechService}
            message={screen.editing.text}
            lastSpokenMessage={screen.lastSpoken}
            announce={announce}
            onRestoreIfEmpty={restoreIfEmpty}
          />
          {screen.speechUnavailable ? <p className="app__speech-note">{SPEECH_UNAVAILABLE_TEXT}</p> : null}
        </section>
        <InputArea
          mode={settings.switchMode}
          calmMode={settings.calmMode}
          reducedMotion={reducedMotion}
          inputState={controller.inputState}
          finishedResults={screen.finished}
          pressButtonHandlers={controller.pressButtonHandlers}
          clock={clock}
          matchMedia={matchMedia}
        />
      </main>
      {screen.uiMode === 'sos-prompt' ? (
        <SosPrompt
          onSend={() => changeUiMode('send-button')}
          onCancel={() => changeUiMode('cancel-button')}
          announce={announce}
          pressButtonRef={pressButtonRef}
        />
      ) : null}
      {screen.uiMode === 'lantern-alert' ? (
        <LanternAlert
          onDismiss={() => changeUiMode('dismiss-button')}
          announce={announce}
          audio={audio}
          calmMode={settings.calmMode}
          reducedMotion={reducedMotion}
          pressButtonRef={pressButtonRef}
        />
      ) : null}
      <LiveRegion message={liveMessage} />
    </div>
  )
}
