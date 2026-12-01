// Keyboard-only flows (accessibility rules 1, 15, 16, 17).
// Every action below is done with `keydown` and `keyup` events only. No pointer events, no direct click.
// Enter on a focused button is a keyboard action. jsdom does not turn it into a click the way a browser does,
// so `activateWithEnter` sends the Enter keydown and, like a browser, clicks only if nothing handled the key.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { createAlertAudioService, type AudioContextLike } from './services/alert-audio-service'
import { SETTINGS_STORAGE_KEY } from './services/settings-store'
import { createSpeechService } from './services/speech-service'
import {
  createFakeAudioContext,
  createFakeClock,
  createFakeMatchMedia,
  createFakeSpeechSynthesis,
  createFakeStorage,
  type FakeClock,
} from './test-support/fakes'

const SOS = '...---...'
const UNDO = '----'
const CONFIRM = '.-.-'
const SPACE = '..--'

let clock: FakeClock
let frames: Array<() => void>

function flushFrame(): void {
  const pending = frames
  frames = []
  act(() => {
    for (const callback of pending) callback()
  })
}

/** One press of a key: keydown, wait, keyup. */
function pressKey(key: string, ms: number): void {
  act(() => {
    fireEvent.keyDown(window, { key })
  })
  clock.advance(ms)
  act(() => {
    fireEvent.keyUp(window, { key })
  })
  clock.advance(50)
  flushFrame()
}

function press(ms: number): void {
  pressKey(' ', ms)
}

/** Presses each symbol with the Space switch, then waits past the letter gap. */
function enter(pattern: string): void {
  for (const symbol of pattern) press(symbol === '.' ? 100 : 800)
  clock.advance(3000)
  flushFrame()
}

/** Focus the control, press Enter, and do what the browser does for Enter on a button if the key was not handled. */
function activateWithEnter(element: HTMLElement): void {
  act(() => {
    element.focus()
  })
  expect(document.activeElement).toBe(element)
  let notHandled = true
  act(() => {
    notHandled = fireEvent.keyDown(element, { key: 'Enter' })
  })
  if (notHandled && element instanceof HTMLButtonElement) {
    act(() => {
      element.click()
    })
  }
  act(() => {
    fireEvent.keyUp(element, { key: 'Enter' })
  })
}

function renderApp(options: { stored?: object } = {}) {
  const storage = createFakeStorage(
    options.stored === undefined ? {} : { [SETTINGS_STORAGE_KEY]: JSON.stringify(options.stored) },
  )
  const synth = createFakeSpeechSynthesis()
  const speechService = createSpeechService(synth as unknown as SpeechSynthesis)
  const audioContext = createFakeAudioContext(clock)
  const audio = createAlertAudioService(audioContext as AudioContextLike)
  const matchMedia = createFakeMatchMedia(false)
  render(
    <App
      speechService={speechService}
      audio={audio}
      clock={clock}
      storage={storage}
      matchMedia={matchMedia.matchMedia}
    />,
  )
  return { storage, synth, audioContext }
}

function messageText(): string {
  const element = screen.queryByTestId('message-text')
  return element === null ? '' : (element.textContent ?? '')
}

function expectPressButtonFocused(): void {
  expect(document.activeElement?.classList.contains('press-button')).toBe(true)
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

describe('keyboard only: typing', () => {
  it('types a letter with Space key presses', () => {
    renderApp()
    enter('.-')
    expect(messageText()).toBe('A')
  })

  it('adds a space and undoes with key presses', () => {
    renderApp()
    enter('.')
    enter(SPACE)
    enter('.-')
    expect(messageText()).toBe('E A')
    enter(UNDO)
    expect(messageText()).toBe('E ')
  })

  it('types with the F and J keys in 2-switch mode', () => {
    renderApp({ stored: { switchMode: 'two-switch' } })
    pressKey('f', 100)
    pressKey('j', 100)
    clock.advance(3000)
    flushFrame()
    expect(messageText()).toBe('A')
  })

  it('types with F and J and ends the letter with Space in 3-switch mode', () => {
    renderApp({ stored: { switchMode: 'three-switch' } })
    pressKey('f', 100)
    pressKey('j', 100)
    pressKey(' ', 100)
    expect(messageText()).toBe('A')
  })
})

describe('keyboard only: confirm and speak', () => {
  it('speaks the message with the confirm code, then again with the Say it again button', () => {
    const { synth } = renderApp()
    enter('.')
    enter(CONFIRM)
    expect(synth.spoken.map((utterance) => utterance.text)).toEqual(['E'])
    expect(messageText()).toBe('')
    activateWithEnter(screen.getByRole('button', { name: 'Say it again' }))
    expect(synth.spoken.map((utterance) => utterance.text)).toEqual(['E', 'E'])
  })
})

describe('keyboard only: SOS', () => {
  it('sends with the Send alert button using Enter, and returns focus to the press button', () => {
    const { audioContext } = renderApp()
    enter('.')
    enter(SOS)
    const prompt = screen.getByRole('alertdialog', { name: 'Send SOS alert?' })
    expect(document.activeElement).toBe(within(prompt).getByRole('button', { name: 'Cancel' }))
    activateWithEnter(within(prompt).getByRole('button', { name: 'Send alert' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(audioContext.toneStarts.length).toBeGreaterThan(0)
    expect(messageText()).toBe('E')
  })

  it('sends with one short key press of the switch', () => {
    renderApp()
    enter(SOS)
    press(100)
    expect(screen.getByRole('alert')).toBeTruthy()
  })

  it('cancels with the undo code', () => {
    renderApp()
    enter('.')
    enter(SOS)
    enter(UNDO)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(messageText()).toBe('E')
  })

  it('cancels with the Cancel button using Enter, and returns focus to the press button', () => {
    renderApp()
    enter(SOS)
    activateWithEnter(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expectPressButtonFocused()
  })

  it('does not act on Space while a prompt button has focus', () => {
    renderApp()
    enter(SOS)
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    expect(cancel.ownerDocument.activeElement).toBe(cancel)
    const notPrevented = fireEvent.keyDown(cancel, { key: ' ' })
    expect(notPrevented).toBe(false)
  })

  it('dismisses the Lantern alert with Enter, stops the tone, and returns focus to the press button', () => {
    const { audioContext } = renderApp()
    enter(SOS)
    press(100)
    const dismiss = screen.getByRole('button', { name: 'Dismiss SOS alert' })
    expect(document.activeElement).toBe(dismiss)
    activateWithEnter(dismiss)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(audioContext.toneStops.length).toBeGreaterThan(0)
    expectPressButtonFocused()
  })
})

describe('keyboard only: settings', () => {
  it('turns on Calm mode with Enter and saves it', () => {
    const { storage } = renderApp()
    enter('.')
    activateWithEnter(screen.getByRole('button', { name: 'Switch to Calm mode' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('calm')
    expect(messageText()).toBe('E')
    expect(storage.snapshot()[SETTINGS_STORAGE_KEY]).toContain('"calmMode":true')
  })

  it('changes the switch mode with Enter on a radio option', () => {
    renderApp()
    activateWithEnter(screen.getByRole('radio', { name: '2-switch' }))
    expect(screen.getByRole('button', { name: /Dot switch/ })).toBeTruthy()
    expect(screen.getByRole('radio', { name: '2-switch' })).toHaveProperty('checked', true)
  })
})

describe('keyboard only: no pointer use', () => {
  it('never needs a network call or a pointer event for a full message', () => {
    renderApp()
    const pointerEvents: string[] = []
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) {
      document.addEventListener(type, () => pointerEvents.push(type), true)
    }
    enter('.')
    enter(CONFIRM)
    expect(pointerEvents).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })
})
