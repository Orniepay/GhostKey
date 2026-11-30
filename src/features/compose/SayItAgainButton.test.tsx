import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSpeechService, type SpeechService } from '../../services/speech-service'
import { createFakeClock, createFakeSpeechSynthesis } from '../../test-support/fakes'
import { SayItAgainButton, SPEECH_UNAVAILABLE_TEXT } from './SayItAgainButton'

function setup(options: { message?: string; last?: string; noSynth?: boolean } = {}) {
  const fake = createFakeSpeechSynthesis()
  const service = createSpeechService(options.noSynth ? undefined : (fake as unknown as SpeechSynthesis))
  const announce = vi.fn<(text: string) => void>()
  const onRestoreIfEmpty = vi.fn<(text: string) => void>()
  const view = render(
    <SayItAgainButton
      speechService={service}
      message={options.message ?? ''}
      lastSpokenMessage={options.last ?? ''}
      announce={announce}
      onRestoreIfEmpty={onRestoreIfEmpty}
    />,
  )
  return { fake, announce, onRestoreIfEmpty, view }
}

const button = () => screen.getByRole('button', { name: 'Say it again' })

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SayItAgainButton', () => {
  it('is an enabled button in the tab order, even with nothing to say', () => {
    setup()
    expect(button().hasAttribute('disabled')).toBe(false)
    expect(button().getAttribute('tabindex')).not.toBe('-1')
  })

  it('speaks the last spoken message within 200 ms on the fake clock', () => {
    const clock = createFakeClock(1000)
    const { fake } = setup({ last: 'water please', message: 'typing' })
    const start = clock.now()
    fireEvent.click(button())
    expect(clock.now() - start).toBeLessThanOrEqual(200)
    expect(fake.calls).toEqual(['cancel', 'speak'])
    expect(fake.spoken[0]?.text).toBe('water please')
  })

  it('announces and speaks nothing when there is nothing to say again', () => {
    const { fake, announce } = setup()
    fireEvent.click(button())
    expect(fake.spoken).toHaveLength(0)
    expect(announce).toHaveBeenCalledWith('Nothing to say again')
  })

  it('shows the unavailable text until the next successful speech', () => {
    const first = setup({ last: 'hi', noSynth: true })
    fireEvent.click(button())
    expect(screen.getByText(SPEECH_UNAVAILABLE_TEXT)).toBeTruthy()
    expect(first.onRestoreIfEmpty).not.toHaveBeenCalled()
    expect(first.fake.spoken).toHaveLength(0)
  })

  it('clears the unavailable text after a successful speech', () => {
    const fake = createFakeSpeechSynthesis()
    let available = false
    const service: SpeechService = {
      speak: (text) => {
        fake.speak({ text, onend: null, onerror: null })
      },
      cancel: () => undefined,
      isAvailable: () => available,
    }
    render(
      <SayItAgainButton
        speechService={service}
        message=""
        lastSpokenMessage="hi"
        announce={() => undefined}
        onRestoreIfEmpty={() => undefined}
      />,
    )
    fireEvent.click(button())
    expect(screen.queryByText(SPEECH_UNAVAILABLE_TEXT)).not.toBeNull()
    available = true
    fireEvent.click(button())
    expect(screen.queryByText(SPEECH_UNAVAILABLE_TEXT)).toBeNull()
    expect(fake.spoken).toHaveLength(1)
  })

  it('announces an error, keeps the text, and asks to restore it', () => {
    const { fake, announce, onRestoreIfEmpty } = setup({ last: 'hello' })
    fireEvent.click(button())
    fake.fireError('synthesis-failed')
    expect(announce).toHaveBeenCalledWith('Speech error, the message is kept')
    expect(onRestoreIfEmpty).toHaveBeenCalledWith('hello')
  })

  it('treats a cancelled or interrupted utterance as no error', () => {
    const { fake, announce, onRestoreIfEmpty } = setup({ last: 'hello' })
    fireEvent.click(button())
    fake.fireError('canceled')
    fake.fireError('interrupted')
    expect(announce).not.toHaveBeenCalled()
    expect(onRestoreIfEmpty).not.toHaveBeenCalled()
  })

  it('speaks only the last spoken message and makes no network call', () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const { fake } = setup({ last: 'confirmed text', message: 'unconfirmed text' })
    fireEvent.click(button())
    expect(fake.spoken.map((u) => u.text)).toEqual(['confirmed text'])
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('does nothing until it is activated', () => {
    const { fake } = setup({ last: 'hello', message: 'typing' })
    expect(fake.spoken).toHaveLength(0)
  })
})
