import type { CSSProperties } from 'react'
import {
  computeHoldProgress,
  type DecodeResult,
  type InputState,
  type SwitchId,
  type SwitchMode,
} from '../../core/morse'
import { HoldIcon } from '../../components/HoldIcon'
import { MorseChart } from '../../components/MorseChart'
import { PressButton } from '../../components/PressButton'
import { TelegraphTape } from '../../components/TelegraphTape'
import type { PointerHandlers } from '../../hooks/use-switch-controller'
import type { MatchMediaFn } from '../../services/match-media-service'
import './InputArea.css'

export interface InputAreaProps {
  readonly mode: SwitchMode
  readonly calmMode: boolean
  readonly reducedMotion: boolean
  readonly inputState: InputState
  /** Decode results of the finished patterns, oldest first. */
  readonly finishedResults: readonly DecodeResult[]
  readonly pressButtonHandlers: (switchId: SwitchId) => PointerHandlers
  /** Reads the same clock the switch controller uses. */
  readonly clock: { now: () => number }
  readonly matchMedia?: MatchMediaFn
}

const SWITCHES_BY_MODE: Readonly<Record<SwitchMode, readonly SwitchId[]>> = {
  'one-switch': ['main'],
  'two-switch': ['dot', 'dash'],
  'three-switch': ['dot', 'dash', 'next'],
}

/** The one-line hint under the button. The pumpkin and ghost words are in the text, not only in emoji. */
function StageHint({ mode, calmMode }: { readonly mode: SwitchMode; readonly calmMode: boolean }) {
  const dot = calmMode ? null : <span aria-hidden="true">🎃 </span>
  const dash = calmMode ? null : <span aria-hidden="true">👻 </span>
  if (mode === 'one-switch') {
    return (
      <p className="hold-stage__hint" data-testid="stage-hint">
        Tap for {dot}dot · Hold for {dash}dash
      </p>
    )
  }
  return (
    <p className="hold-stage__hint" data-testid="stage-hint">
      J for {dot}dot · K for {dash}dash{mode === 'three-switch' ? ' · L ends the letter' : ''}
    </p>
  )
}

function reveal(index: number): CSSProperties {
  return { '--reveal-i': index } as CSSProperties
}

export function InputArea({
  mode,
  calmMode,
  reducedMotion,
  inputState,
  finishedResults,
  pressButtonHandlers,
  clock,
  matchMedia,
}: InputAreaProps) {
  const switches = SWITCHES_BY_MODE[mode]
  const held = inputState.heldSwitches
  const mainStart = held.get('main')

  // One-switch mode takes progress from the core. The other modes have no hold limit.
  const progress =
    mode === 'one-switch' && mainStart !== undefined
      ? computeHoldProgress(mainStart, clock.now(), inputState.timingSettings.dashLimitMs)
      : { holdProgress: 0, isDash: held.has('dash') && mode !== 'one-switch' }

  return (
    <section className="input-area" aria-label="Input">
      <div className="input-area__tape" data-reveal style={reveal(2)}>
        <TelegraphTape
          finishedResults={finishedResults}
          pendingPattern={inputState.pendingPattern}
          calm={calmMode}
          matchMedia={matchMedia}
        />
      </div>
      <div className="input-area__stage hold-stage" data-reveal style={reveal(3)} data-held={held.size > 0}>
        <div className="hold-stage__orb">
          <div className="hold-stage__glow" aria-hidden="true" />
          <div className="hold-stage__float">
            <HoldIcon
              holdProgress={progress.holdProgress}
              isDash={progress.isDash}
              heldCount={held.size}
              mode={mode}
              calmMode={calmMode}
              reducedMotion={reducedMotion}
            />
          </div>
        </div>
        <div className="input-area__buttons">
          {switches.map((switchId) => (
            <PressButton
              key={switchId}
              switchId={switchId}
              handlers={pressButtonHandlers(switchId)}
              held={held.has(switchId)}
            />
          ))}
        </div>
        <StageHint mode={mode} calmMode={calmMode} />
      </div>
      <div className="input-area__chart" data-reveal style={reveal(4)}>
        <MorseChart pendingPattern={inputState.pendingPattern} calm={calmMode} matchMedia={matchMedia} />
      </div>
    </section>
  )
}
