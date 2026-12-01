import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { InputEvent, SwitchMode } from './core/morse'
import type { AlertAudioService } from './services/alert-audio-service'
import { SETTINGS_STORAGE_KEY } from './services/settings-store'
import type { SpeechService } from './services/speech-service'
import { createFakeClock, createFakeMatchMedia, createFakeStorage, type FakeClock } from './test-support/fakes'

// Records every event sent to the core, then runs the real core function.
const sent = vi.hoisted(() => ({ events: [] as InputEvent[] }))

vi.mock('./core/morse', async (importOriginal) => {
  const original = await importOriginal<typeof import('./core/morse')>()
  return {
    ...original,
    applyInputEvent: (...args: Parameters<typeof original.applyInputEvent>) => {
      sent.events.push(args[2])
      return original.applyInputEvent(...args)
    },
  }
})

const speech: SpeechService = { speak() {}, cancel() {}, isAvailable: () => true }
const audio: AlertAudioService = { start() {}, stop() {}, isAvailable: () => true }

const MODES: readonly SwitchMode[] = ['one-switch', 'two-switch', 'three-switch']
const RADIO_NAME: Readonly<Record<SwitchMode, string>> = {
  'one-switch': '1-switch',
  'two-switch': '2-switch',
  'three-switch': '3-switch',
}

let clock: FakeClock
let frames: Array<() => void>

function flushFrame(): void {
  const pending = frames
  frames = []
  act(() => {
    for (const callback of pending) callback()
  })
}

function press(ms: number): void {
  act(() => {
    fireEvent.keyDown(window, { key: ' ' })
  })
  clock.advance(ms)
  act(() => {
    fireEvent.keyUp(window, { key: ' ' })
  })
  clock.advance(50)
  flushFrame()
}

/** Enters one finished letter in 1-switch mode. */
function enterLetter(pattern: string): void {
  for (const symbol of pattern) press(symbol === '.' ? 100 : 800)
  clock.advance(3000)
  flushFrame()
}

function symbolsOf(element: Element): string {
  return [...element.querySelectorAll('[data-testid="tape-symbol"]')]
    .map((symbol) => symbol.getAttribute('data-symbol') ?? '')
    .join('')
}

function snapshot(): { message: string; finishedGroups: string[] } {
  return {
    message: screen.queryByTestId('message-text')?.textContent ?? '',
    finishedGroups: screen.queryAllByTestId('tape-group').map(symbolsOf),
  }
}

function modeChangeCount(): number {
  return sent.events.filter((event) => event.kind === 'mode-change').length
}

type Step = { readonly kind: 'mode'; readonly mode: SwitchMode } | { readonly kind: 'calm' }

const modeArb = fc.constantFrom(...MODES)
const stepArb: fc.Arbitrary<Step> = fc.oneof(
  modeArb.map((mode): Step => ({ kind: 'mode', mode })),
  fc.constant<Step>({ kind: 'calm' }),
)
const letterArb = fc.constantFrom('.', '-', '.-', '-...', '--')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  clock = createFakeClock(1000)
  frames = []
  sent.events.length = 0
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
    frames.push(callback)
    return frames.length
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('data-theme')
})

describe('App mode changes', () => {
  // Feature: main-screen, Property 22: Toggling Calm_Mode or choosing a Switch_Mode sends at most the minimum required core events and preserves unrelated state
  // Validates: Requirement 15.2, 15.3
  it(
    'sends one mode-change per different mode, none otherwise, and keeps the message and finished tape',
    () => {
      fc.assert(
        fc.property(modeArb, fc.array(letterArb, { maxLength: 2 }), fc.array(stepArb, { minLength: 1, maxLength: 6 }), (
          startMode,
          letters,
          steps,
        ) => {
          const storage = createFakeStorage({
            [SETTINGS_STORAGE_KEY]: JSON.stringify({ calmMode: false, switchMode: startMode }),
          })
          const matchMedia = createFakeMatchMedia(false)
          sent.events.length = 0
          render(
            <App
              speechService={speech}
              audio={audio}
              clock={clock}
              storage={storage}
              matchMedia={matchMedia.matchMedia}
            />,
          )
          // Letters can only be typed with the main switch in 1-switch mode.
          if (startMode === 'one-switch') for (const letter of letters) enterLetter(letter)
          const before = snapshot()
          sent.events.length = 0

          let current = startMode
          let expected = 0
          for (const step of steps) {
            if (step.kind === 'calm') {
              fireEvent.click(screen.getByRole('button', { name: /^Switch to (Calm|Kiroween) mode$/ }))
            } else {
              fireEvent.click(screen.getByRole('radio', { name: RADIO_NAME[step.mode] }))
              if (step.mode !== current) expected += 1
              current = step.mode
            }
            expect(modeChangeCount()).toBe(expected)
            expect(snapshot()).toEqual(before)
          }
          expect(fetch).not.toHaveBeenCalled()
          cleanup()
        }),
        { numRuns: 100 },
      )
    },
    120_000,
  )

  it('sends exactly one mode-change when 1-switch changes to 2-switch, and none for the same mode', () => {
    render(<App speechService={speech} audio={audio} clock={clock} storage={createFakeStorage()} />)
    sent.events.length = 0
    fireEvent.click(screen.getByRole('radio', { name: '1-switch' }))
    expect(modeChangeCount()).toBe(0)
    fireEvent.click(screen.getByRole('radio', { name: '2-switch' }))
    expect(modeChangeCount()).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Calm mode' }))
    expect(modeChangeCount()).toBe(1)
  })
})
