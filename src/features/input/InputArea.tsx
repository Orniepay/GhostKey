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
      <TelegraphTape
        finishedResults={finishedResults}
        pendingPattern={inputState.pendingPattern}
        calm={calmMode}
        matchMedia={matchMedia}
      />
      <div className="input-area__icon">
        <HoldIcon
          holdProgress={progress.holdProgress}
          isDash={progress.isDash}
          heldCount={held.size}
          mode={mode}
          calmMode={calmMode}
          reducedMotion={reducedMotion}
        />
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
      <MorseChart pendingPattern={inputState.pendingPattern} calm={calmMode} matchMedia={matchMedia} />
    </section>
  )
}
