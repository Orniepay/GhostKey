import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { AlertAudioService } from './services/alert-audio-service'
import { SETTINGS_STORAGE_KEY } from './services/settings-store'
import type { SpeechErrorReason, SpeechService } from './services/speech-service'
import { createFakeClock, createFakeMatchMedia, createFakeStorage, type FakeClock } from './test-support/fakes'

interface FakeSpeech extends SpeechService {
  readonly spoken: string[]
  readonly errorHandlers: Array<(reason: SpeechErrorReason) => void>
}

function createSpeech(available = true): FakeSpeech {
  const spoken: string[] = []
  const errorHandlers: Array<(reason: SpeechErrorReason) => void> = []
  return {
    spoken,
    errorHandlers,
    speak(text, onError) {
      spoken.push(text)
      errorHandlers.push(onError)
    },
    cancel() {},
    isAvailable: () => available,
  }
}

function createAudio(): AlertAudioService & { starts: number; stops: number } {
  const audio = {
    starts: 0,
    stops: 0,
    start() {
      audio.starts += 1
    },
    stop() {
      audio.stops += 1
    },
    isAvailable: () => true,
  }
  return audio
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

/** Presses each symbol, then waits past the letter gap so the letter finishes. */
function enter(pattern: string): void {
  for (const symbol of pattern) press(symbol === '.' ? 100 : 800)
  clock.advance(3000)
  flushFrame()
}

const SOS = '...---...'
const UNDO = '----'
const CONFIRM = '.-.-'
const SPACE = '..--'

function renderApp(options: { speech?: SpeechService; audio?: AlertAudioService; stored?: object } = {}) {
  const storage = createFakeStorage(
    options.stored === undefined ? {} : { [SETTINGS_STORAGE_KEY]: JSON.stringify(options.stored) },
  )
  const speech = options.speech ?? createSpeech()
  const audio = options.audio ?? createAudio()
  const matchMedia = createFakeMatchMedia(false)
  const view = render(
    <App speechService={speech} audio={audio} clock={clock} storage={storage} matchMedia={matchMedia.matchMedia} />,
  )
  return { ...view, storage, speech, audio, matchMedia }
}

function messageText(): string {
  const element = screen.queryByTestId('message-text')
  return element === null ? '' : (element.textContent ?? '')
}

/** The live region shows one message at a time, so step the fake timers and collect each one. */
function announcements(): string[] {
  const seen: string[] = []
  for (let step = 0; step < 40; step += 1) {
    seen.push((screen.getByRole('status').textContent ?? '').replace(/\u200B/g, ''))
    act(() => {
      vi.advanceTimersByTime(100)
    })
  }
  return seen
}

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
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('data-theme')
})

describe('App first render', () => {
  it('defaults to Halloween mode, one switch, with the scene', () => {
    const { container } = renderApp()
    expect(document.documentElement.getAttribute('data-theme')).toBe('halloween')
    expect(screen.getAllByRole('button', { name: /Switch, or Space key/ })).toHaveLength(1)
    expect(container.querySelector('img.app__scene')).not.toBeNull()
    expect(container.querySelector('img.app__scene')?.getAttribute('alt')).toBe('')
    expect(screen.getByRole('heading', { level: 1, name: 'Ghost Key' })).toBeTruthy()
    expect(screen.getByRole('main')).toBeTruthy()
  })

  it('uses saved settings on the first render', () => {
    const { container } = renderApp({ stored: { calmMode: true, switchMode: 'two-switch' } })
    expect(document.documentElement.getAttribute('data-theme')).toBe('calm')
    expect(container.querySelector('img.app__scene')).toBeNull()
    expect(screen.getByRole('button', { name: /Dot switch/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Dash switch/ })).toBeTruthy()
  })

  it('gives every button and control a unique, non-empty name', () => {
    renderApp()
    const names = [...screen.getAllByRole('button'), ...screen.getAllByRole('radio')].map(
      (element) =>
        element.getAttribute('aria-label') ?? element.closest('label')?.textContent ?? element.textContent ?? '',
    )
    expect(names.every((name) => name.trim() !== '')).toBe(true)
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('typing', () => {
  it('appends a letter and announces it', () => {
    renderApp()
    enter('.-')
    expect(messageText()).toBe('A')
    expect(announcements()).toContain('Letter A')
  })

  it('leaves the text unchanged and announces an invalid pattern', () => {
    renderApp()
    enter('.-')
    enter('......-')
    expect(messageText()).toBe('A')
    expect(announcements()).toContain('Not a letter')
  })

  it('adds a space and undoes with four dashes', () => {
    renderApp()
    enter('.')
    enter(SPACE)
    enter('.-')
    expect(messageText()).toBe('E A')
    enter(UNDO)
    expect(messageText()).toBe('E ')
  })
})

describe('speech', () => {
  it('speaks and clears on confirm, then repeats on an empty confirm', () => {
    const { speech } = renderApp()
    const spoken = (speech as FakeSpeech).spoken
    enter('.')
    enter(CONFIRM)
    expect(spoken).toEqual(['E'])
    expect(messageText()).toBe('')
    enter(CONFIRM)
    expect(spoken).toEqual(['E', 'E'])
    expect(messageText()).toBe('')
  })

  it('repeats with the Say it again button', () => {
    const { speech } = renderApp()
    enter('.')
    enter(CONFIRM)
    fireEvent.click(screen.getByRole('button', { name: 'Say it again' }))
    expect((speech as FakeSpeech).spoken).toEqual(['E', 'E'])
  })

  it('keeps the message and shows a note when speech is not available', () => {
    renderApp({ speech: createSpeech(false) })
    enter('.')
    enter(CONFIRM)
    expect(messageText()).toBe('E')
    expect(screen.getByText('Speech is not available on this device')).toBeTruthy()
  })

  it('speaks nothing for an empty confirm with nothing said before', () => {
    const { speech } = renderApp()
    enter(CONFIRM)
    expect((speech as FakeSpeech).spoken).toEqual([])
  })
})

describe('SOS flow', () => {
  it('opens a prompt, keeps the message, and cancels with the undo code', () => {
    renderApp()
    enter('.')
    enter(SOS)
    const prompt = screen.getByRole('alertdialog', { name: 'Send SOS alert?' })
    expect(prompt).toBeTruthy()
    expect(messageText()).toBe('E')
    enter(UNDO)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(messageText()).toBe('E')
  })

  it('shows the alert after one short press and starts and stops the tone', () => {
    const { audio } = renderApp()
    enter(SOS)
    press(100)
    expect(screen.getByRole('alert')).toBeTruthy()
    expect((audio as ReturnType<typeof createAudio>).starts).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss SOS alert' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect((audio as ReturnType<typeof createAudio>).stops).toBeGreaterThan(0)
  })

  it('sends with the Send alert button and never changes the message', () => {
    renderApp()
    enter('.')
    enter(SOS)
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Send alert' }))
    expect(screen.getByRole('alert')).toBeTruthy()
    enter('.-')
    expect(messageText()).toBe('E')
  })
})

describe('settings', () => {
  it('switches to Calm mode at once without losing the message', () => {
    const { storage } = renderApp()
    enter('.')
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Calm mode' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('calm')
    expect(messageText()).toBe('E')
    expect(storage.snapshot()[SETTINGS_STORAGE_KEY]).toContain('"calmMode":true')
    // The button now offers the way back.
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Kiroween mode' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('halloween')
    expect(messageText()).toBe('E')
  })

  it('changes the switch mode and keeps the message', () => {
    renderApp()
    enter('.')
    fireEvent.click(screen.getByRole('radio', { name: '3-switch' }))
    expect(screen.getByRole('button', { name: /End letter switch/ })).toBeTruthy()
    expect(messageText()).toBe('E')
  })

  it('makes no network call', () => {
    renderApp()
    enter('.')
    enter(CONFIRM)
    expect(fetch).not.toHaveBeenCalled()
  })
})
