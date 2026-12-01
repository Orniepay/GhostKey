import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { AlertAudioService } from './services/alert-audio-service'
import type { SpeechService } from './services/speech-service'
import { createFakeClock, createFakeMatchMedia, createFakeStorage, type FakeClock } from './test-support/fakes'

const speech: SpeechService = { speak() {}, cancel() {}, isAvailable: () => true }
const audio: AlertAudioService = { start() {}, stop() {}, isAvailable: () => true }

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

function pressSymbols(pattern: string): void {
  for (const symbol of pattern) press(symbol === '.' ? 100 : 800)
}

/** Presses the pattern, then waits past the letter gap so the letter finishes. */
function enter(pattern: string): void {
  pressSymbols(pattern)
  clock.advance(3000)
  flushFrame()
}

interface Snapshot {
  readonly message: string
  readonly finishedGroups: string[]
  readonly pendingSymbols: string
}

function symbolsOf(element: Element): string {
  return [...element.querySelectorAll('[data-testid="tape-symbol"]')]
    .map((symbol) => symbol.getAttribute('data-symbol') ?? '')
    .join('')
}

function snapshot(): Snapshot {
  const pending = screen.queryByTestId('tape-pending')
  return {
    message: screen.queryByTestId('message-text')?.textContent ?? '',
    finishedGroups: screen.queryAllByTestId('tape-group').map(symbolsOf),
    pendingSymbols: pending === null ? '' : symbolsOf(pending),
  }
}

type Toggle = 'calm' | 'motion'

// Letters that decode to characters, plus the space code. No SOS, confirm or undo.
const finishedPattern = fc.constantFrom('.', '-', '.-', '-...', '-.-.', '..--', '--', '...')
const pendingPattern = fc.stringMatching(/^[.-]{0,3}$/)
const toggles = fc.array(fc.constantFrom<Toggle>('calm', 'motion'), { minLength: 1, maxLength: 4 })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  clock = createFakeClock(1000)
  frames = []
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

describe('App appearance toggles', () => {
  // Feature: main-screen, Property 11: Changing reduced-motion or calm-mode preference never changes non-visual state
  // Validates: Requirement 6.9, 6.11, 15.2
  it(
    'keeps the message, finished tape, and pending symbols when appearance changes',
    () => {
      fc.assert(
        fc.property(
          fc.array(finishedPattern, { maxLength: 3 }),
          pendingPattern,
          toggles,
          (finished, pending, ops) => {
            const matchMedia = createFakeMatchMedia(false)
            render(
              <App
                speechService={speech}
                audio={audio}
                clock={clock}
                storage={createFakeStorage()}
                matchMedia={matchMedia.matchMedia}
              />,
            )
            for (const pattern of finished) enter(pattern)
            pressSymbols(pending)
            const before = snapshot()

            let calm = false
            let motion = false
            for (const op of ops) {
              if (op === 'calm') {
                fireEvent.click(screen.getByRole('button', { name: /^Switch to (Calm|Kiroween) mode$/ }))
                calm = !calm
              } else {
                motion = !motion
                act(() => matchMedia.setMatches(motion))
              }
              expect(snapshot()).toEqual(before)
            }
            expect(document.documentElement.getAttribute('data-theme')).toBe(calm ? 'calm' : 'halloween')
            expect(fetch).not.toHaveBeenCalled()
            cleanup()
          },
        ),
        { numRuns: 100 },
      )
    },
    120_000,
  )

  it('keeps a known message and pending dot when Calm mode is switched on', () => {
    render(<App speechService={speech} audio={audio} clock={clock} storage={createFakeStorage()} />)
    enter('.')
    pressSymbols('-')
    const before = snapshot()
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Calm mode' }))
    expect(snapshot()).toEqual(before)
    expect(before.message).toBe('E')
    expect(before.pendingSymbols).toBe('-')
  })
})
