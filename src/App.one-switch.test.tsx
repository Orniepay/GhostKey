/**
 * One-switch-only flow tests (accessibility rule 1, requirements 19.5, 13.2, 14.17).
 *
 * Every test here sends only the key events of the single `main` switch (Space).
 * No click, no other key, no pointer event is used to complete an action.
 *
 * Known limit, set in the requirements Introduction: the settings controls and the
 * "Say it again" button need a keyboard or a pointer. They cannot be reached with
 * the single Space switch alone, so they are not covered here. They are covered by
 * the keyboard-only tests.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { AlertAudioService } from './services/alert-audio-service'
import type { SpeechService } from './services/speech-service'
import { createFakeClock, createFakeMatchMedia, createFakeStorage, type FakeClock } from './test-support/fakes'

const SOS = '...---...'
const UNDO = '----'
const CONFIRM = '.-.-'
const SPACE = '..--'

let clock: FakeClock
let frames: Array<() => void>
let spoken: string[]
let alertToneStarts: number

function createSpeech(): SpeechService {
  return {
    speak(text) {
      spoken.push(text)
    },
    cancel() {},
    isAvailable: () => true,
  }
}

function createAudio(): AlertAudioService {
  return {
    start() {
      alertToneStarts += 1
    },
    stop() {},
    isAvailable: () => true,
  }
}

function flushFrame(): void {
  const pending = frames
  frames = []
  act(() => {
    for (const callback of pending) callback()
  })
}

/** One Space press: key down, hold, key up. Nothing else is dispatched. */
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

function enter(pattern: string): void {
  for (const symbol of pattern) press(symbol === '.' ? 100 : 800)
  clock.advance(3000)
  flushFrame()
}

function messageText(): string {
  const element = screen.queryByTestId('message-text')
  return element === null ? '' : (element.textContent ?? '')
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  clock = createFakeClock(1000)
  frames = []
  spoken = []
  alertToneStarts = 0
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
    frames.push(callback)
    return frames.length
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
  vi.stubGlobal('fetch', vi.fn())
  render(
    <App
      speechService={createSpeech()}
      audio={createAudio()}
      clock={clock}
      storage={createFakeStorage({})}
      matchMedia={createFakeMatchMedia(false).matchMedia}
    />,
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('data-theme')
})

describe('one-switch only (Space)', () => {
  it('types a letter', () => {
    enter('.-')
    expect(messageText()).toBe('A')
  })

  it('adds a space', () => {
    enter('.')
    enter(SPACE)
    enter('.-')
    expect(messageText()).toBe('E A')
  })

  it('undoes the last pattern', () => {
    enter('.')
    enter('.-')
    expect(messageText()).toBe('EA')
    enter(UNDO)
    expect(messageText()).toBe('E')
  })

  it('confirms and speaks the message', () => {
    enter('.')
    enter(CONFIRM)
    expect(spoken).toEqual(['E'])
    expect(messageText()).toBe('')
  })

  it('opens the SOS prompt, sends it with one press, and dismisses the alert', () => {
    enter('.')
    enter(SOS)
    expect(screen.getByRole('alertdialog', { name: 'Send SOS alert?' })).toBeTruthy()
    press(100)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(alertToneStarts).toBe(1)
    expect(messageText()).toBe('E')
    // The alert is dismissed with the undo code on the same switch.
    enter(UNDO)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(messageText()).toBe('E')
  })

  it('keeps the SOS prompt open on a dash press (it starts the undo code, requirement 13.3)', () => {
    enter(SOS)
    press(800)
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('cancels the SOS prompt with the undo code', () => {
    enter(SOS)
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    enter(UNDO)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
