/// <reference types="vite/client" />
import { act, cleanup, render } from '@testing-library/react'
import fc from 'fast-check'
import { Component, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HoldIcon, HoldIconBoundary } from '../components/HoldIcon'
import { DEFAULT_TIMING_SETTINGS, EMPTY_EDITING_STATE, type PipelineResult } from '../core/morse'
import { createFakeClock } from '../test-support/fakes'
import { useSwitchController } from './use-switch-controller'

type Visual = 'mounted' | 'unmounted' | 'failed' | 'loading'

const VISUALS: readonly Visual[] = ['mounted', 'unmounted', 'failed', 'loading']

type Op =
  | { readonly kind: 'down' }
  | { readonly kind: 'up' }
  | { readonly kind: 'frame' }
  | { readonly kind: 'wait'; readonly ms: number }

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.constant<Op>({ kind: 'down' }),
  fc.constant<Op>({ kind: 'up' }),
  fc.constant<Op>({ kind: 'frame' }),
  fc.integer({ min: 1, max: 2500 }).map<Op>((ms) => ({ kind: 'wait', ms })),
)

function Thrower(): ReactNode {
  throw new Error('visual layer failed')
}

class SilentBoundary extends Component<{ readonly children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }
  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

interface HarnessProps {
  readonly visual: Visual
  readonly reducedMotion: boolean
  readonly clock: { now: () => number }
  readonly onResult: (result: PipelineResult) => void
}

function Harness({ visual, reducedMotion, clock, onResult }: HarnessProps) {
  const controller = useSwitchController('one-switch', clock, {
    editingState: EMPTY_EDITING_STATE,
    onPipelineResult: onResult,
  })
  const heldCount = controller.heldSwitches.size
  const icon = (
    <HoldIcon
      holdProgress={heldCount > 0 ? 0.5 : 0}
      isDash={false}
      heldCount={heldCount}
      mode="one-switch"
      calmMode={false}
      reducedMotion={reducedMotion}
    />
  )
  if (visual === 'unmounted') return null
  // "loading": the images never finish loading in jsdom, so the icon stays in its loading state.
  if (visual === 'loading') return icon
  if (visual === 'mounted') return <HoldIconBoundary>{icon}</HoldIconBoundary>
  return (
    <SilentBoundary>
      <Thrower />
      {icon}
    </SilentBoundary>
  )
}

function replay(ops: readonly Op[], visual: Visual, reducedMotion: boolean): (string | null)[] {
  const callbacks = new Map<number, FrameRequestCallback>()
  let nextId = 1
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
    const id = nextId++
    callbacks.set(id, cb)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    callbacks.delete(id)
  })
  const runFrame = (): void => {
    const entries = [...callbacks.values()]
    callbacks.clear()
    for (const cb of entries) cb(0)
  }

  const clock = createFakeClock(1000)
  const finished: (string | null)[] = []
  const onResult = (result: PipelineResult): void => {
    if (result.finishedPattern !== null) finished.push(result.finishedPattern)
  }
  const view = render(
    <Harness visual={visual} reducedMotion={reducedMotion} clock={clock} onResult={onResult} />,
  )
  const keyEvent = (type: 'keydown' | 'keyup'): void => {
    act(() => {
      window.dispatchEvent(new KeyboardEvent(type, { key: ' ', bubbles: true, cancelable: true }))
    })
  }
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    for (const op of ops) {
      if (op.kind === 'down') keyEvent('keydown')
      else if (op.kind === 'up') keyEvent('keyup')
      else if (op.kind === 'wait') clock.advance(op.ms)
      else act(runFrame)
    }
    // Release anything still held, then let the final letter finish.
    keyEvent('keyup')
    clock.advance(10000)
    act(runFrame)
  } finally {
    spy.mockRestore()
    view.unmount()
    cleanup()
    vi.unstubAllGlobals()
  }
  return finished
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('visual layer and input classification', () => {
  // Feature: main-screen, Property 12: Visual layer and motion preference never change input classification
  // Validates: Requirements 8.4, 8.5, 8.6
  it('gives identical finishedPattern sequences for every visual state and motion setting', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        const baseline = replay(ops, 'unmounted', false)
        for (const visual of VISUALS) {
          for (const reducedMotion of [false, true]) {
            expect(replay(ops, visual, reducedMotion)).toEqual(baseline)
          }
        }
      }),
      { numRuns: 100 },
    )
    // 100 runs x 8 replays, each with a full render. Takes ~1.5 s alone, over 5 s under parallel load.
  }, 60_000)

  it('classifies a short and a long press the same with the icon failed', () => {
    const ops: Op[] = [
      { kind: 'down' },
      { kind: 'wait', ms: 100 },
      { kind: 'up' },
      { kind: 'wait', ms: 100 },
      { kind: 'down' },
      { kind: 'wait', ms: DEFAULT_TIMING_SETTINGS.dashLimitMs + 100 },
      { kind: 'up' },
    ]
    expect(replay(ops, 'failed', true)).toEqual(replay(ops, 'unmounted', false))
    expect(replay(ops, 'failed', true)).toEqual(['.-'])
  })
})
