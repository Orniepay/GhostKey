import { describe, expect, it } from 'vitest'
import {
  createFakeAudioContext,
  createFakeClock,
  createFakeMatchMedia,
  createFakeSpeechSynthesis,
  createFakeStorage,
  createThrowingStorage,
  type FakeUtterance,
} from './fakes'

function utterance(text: string): FakeUtterance {
  return { text, onend: null, onerror: null }
}

describe('createFakeClock', () => {
  it('starts at 0, advances, and can be set backwards', () => {
    const clock = createFakeClock()
    expect(clock.now()).toBe(0)
    clock.advance(250)
    clock.advance(50)
    expect(clock.now()).toBe(300)
    clock.set(100)
    expect(clock.now()).toBe(100)
  })

  it('does not move on its own', () => {
    const clock = createFakeClock(5)
    expect(clock.now()).toBe(clock.now())
  })
})

describe('createFakeSpeechSynthesis', () => {
  it('records speak and cancel in order', () => {
    const synth = createFakeSpeechSynthesis()
    synth.cancel()
    synth.speak(utterance('hello'))
    expect(synth.calls).toEqual(['cancel', 'speak'])
    expect(synth.cancelCount).toBe(1)
    expect(synth.spoken.map((u) => u.text)).toEqual(['hello'])
  })

  it('fires onend and onerror on demand for the latest or a chosen utterance', () => {
    const synth = createFakeSpeechSynthesis()
    const first = utterance('one')
    const second = utterance('two')
    const events: string[] = []
    first.onend = () => events.push('first-end')
    second.onend = () => events.push('second-end')
    second.onerror = (e) => events.push(`second-error:${e.error}`)
    synth.speak(first)
    synth.speak(second)
    expect(events).toEqual([])
    synth.fireEnd()
    synth.fireEnd(0)
    synth.fireError('canceled')
    expect(events).toEqual(['second-end', 'first-end', 'second-error:canceled'])
  })

  it('ignores events when nothing was spoken or no handler is set', () => {
    const synth = createFakeSpeechSynthesis()
    expect(() => synth.fireEnd()).not.toThrow()
    synth.speak(utterance('x'))
    expect(() => synth.fireError('boom')).not.toThrow()
  })
})

describe('createFakeAudioContext', () => {
  it('records tone starts with the fake clock reading', () => {
    const clock = createFakeClock()
    const context = createFakeAudioContext(clock)
    const first = context.createOscillator()
    first.connect(context.destination)
    first.start()
    clock.advance(600)
    const second = context.createOscillator()
    second.start(0.1)
    second.stop()
    expect(context.toneStarts).toEqual([
      { atMs: 0, whenSeconds: 0 },
      { atMs: 600, whenSeconds: 0.1 },
    ])
    expect(context.toneStops).toEqual([600])
  })

  it('reports currentTime in seconds from the fake clock', () => {
    const clock = createFakeClock()
    const context = createFakeAudioContext(clock)
    clock.advance(1500)
    expect(context.currentTime).toBe(1.5)
  })
})

describe('createFakeMatchMedia', () => {
  it('returns the controllable matches value and records the query', () => {
    const fake = createFakeMatchMedia(true)
    const list = fake.matchMedia('(prefers-reduced-motion: reduce)')
    expect(list.matches).toBe(true)
    expect(list.media).toBe('(prefers-reduced-motion: reduce)')
    expect(fake.queries).toEqual(['(prefers-reduced-motion: reduce)'])
  })

  it('sends change events until a listener is removed', () => {
    const fake = createFakeMatchMedia(false)
    const list = fake.matchMedia('q')
    const seen: boolean[] = []
    const listener = (e: { matches: boolean }) => seen.push(e.matches)
    list.addEventListener('change', listener)
    expect(fake.listenerCount).toBe(1)
    fake.setMatches(true)
    expect(list.matches).toBe(true)
    list.removeEventListener('change', listener)
    fake.setMatches(false)
    expect(seen).toEqual([true])
    expect(fake.listenerCount).toBe(0)
  })
})

describe('createFakeStorage', () => {
  it('stores and returns values, and null for missing keys', () => {
    const storage = createFakeStorage()
    expect(storage.getItem('a')).toBeNull()
    storage.setItem('a', '1')
    expect(storage.getItem('a')).toBe('1')
    expect(storage.snapshot()).toEqual({ a: '1' })
  })

  it('starts with initial values', () => {
    expect(createFakeStorage({ k: 'v' }).getItem('k')).toBe('v')
  })
})

describe('createThrowingStorage', () => {
  it('throws on read and write by default', () => {
    const storage = createThrowingStorage()
    expect(() => storage.getItem('a')).toThrow()
    expect(() => storage.setItem('a', '1')).toThrow()
  })

  it('can fail only reads', () => {
    const storage = createThrowingStorage({ failRead: true, failWrite: false })
    storage.setItem('a', '1')
    expect(() => storage.getItem('a')).toThrow()
    expect(storage.snapshot()).toEqual({ a: '1' })
  })

  it('can fail only writes', () => {
    const storage = createThrowingStorage({ failRead: false, failWrite: true })
    expect(storage.getItem('a')).toBeNull()
    expect(() => storage.setItem('a', '1')).toThrow()
  })
})
