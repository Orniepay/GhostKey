import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'
import type { AlertAudioService } from './services/alert-audio-service'
import type { SpeechService } from './services/speech-service'
import { createFakeClock, createFakeMatchMedia, createFakeStorage } from './test-support/fakes'

const speech: SpeechService = { speak() {}, cancel() {}, isAvailable: () => true }
const audio: AlertAudioService = { start() {}, stop() {}, isAvailable: () => true }

function renderApp() {
  return render(
    <App
      speechService={speech}
      audio={audio}
      clock={createFakeClock(1000)}
      storage={createFakeStorage()}
      matchMedia={createFakeMatchMedia(false).matchMedia}
    />,
  )
}

describe('App layout', () => {
  // Validates: Requirement 20.7
  it('puts the settings in the top bar, before the message and the press button in keyboard order', () => {
    renderApp()
    const banner = screen.getByRole('banner')
    const calm = within(banner).getByRole('button', { name: 'Calm mode' })
    expect(within(banner).getAllByRole('radio')).toHaveLength(3)
    const message = screen.getByRole('region', { name: 'Message' })
    const press = screen.getByRole('button', { name: 'Switch, or Space key' })
    expect(calm.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(calm.compareDocumentPosition(press) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  // Validates: Requirement 20.1
  it('shows the scene and its ambient layers in Halloween mode only', () => {
    const { container, unmount } = renderApp()
    expect(container.querySelector('img.app__scene')).not.toBeNull()
    expect(container.querySelector('.app__ambient .app__lantern')).not.toBeNull()
    unmount()
    const calm = render(
      <App
        speechService={speech}
        audio={audio}
        clock={createFakeClock(1000)}
        storage={createFakeStorage({ 'ghost-key:settings': JSON.stringify({ calmMode: true, switchMode: 'one-switch' }) })}
        matchMedia={createFakeMatchMedia(false).matchMedia}
      />,
    )
    expect(calm.container.querySelector('img.app__scene')).toBeNull()
    expect(calm.container.querySelector('.app__ambient')).toBeNull()
  })
})
