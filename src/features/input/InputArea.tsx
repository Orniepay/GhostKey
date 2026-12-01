import { useEffect, useState } from 'react'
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

/** Shown under the one-switch portal. */
export const ONE_SWITCH_HINT = 'Tap for a dot. Hold for a dash.'

const SWITCHES_BY_MODE: Readonly<Record<SwitchMode, readonly SwitchId[]>> = {
  'one-switch': ['main'],
  'two-switch': ['dot', 'dash'],
  'three-switch': ['dot', 'dash', 'next'],
}

/**
 * Draws a new frame on every animation frame while the one-switch key is held, so the ring fills
 * and the pumpkin turns into the ghost at the dash limit while the press is still going.
 * The core input state does not change while time passes during a hold, so nothing else redraws.
 * The loop only reads the clock; it never sends input. It stops with a flag (no cancelAnimationFrame).
 */
function useHoldFrames(active: boolean): void {
  const [, setFrame] = useState(0)
  useEffect(() => {
    if (!active || typeof requestAnimationFrame !== 'function') return undefined
    let stopped = false
    const tick = (): void => {
      if (stopped) return
      setFrame((n) => (n + 1) % 1_000_000)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    return () => {
      stopped = true
    }
  }, [active])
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
  useHoldFrames(mode === 'one-switch' && mainStart !== undefined)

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
      {mode === 'one-switch' ? <p className="input-area__hint">{ONE_SWITCH_HINT}</p> : null}
      <MorseChart pendingPattern={inputState.pendingPattern} calm={calmMode} matchMedia={matchMedia} />
    </section>
  )
}
