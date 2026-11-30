import { useEffect } from 'react'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveRegion } from '../components/LiveRegion'
import { ANNOUNCE_GAP_MS, useLiveAnnouncer, type LiveAnnouncer } from './use-live-announcer'

const handle: { current: LiveAnnouncer } = { current: { message: '', announce: () => undefined } }
const seen: string[] = []

function Harness() {
  const announcer = useLiveAnnouncer()
  useEffect(() => {
    handle.current = announcer
    if (seen[seen.length - 1] !== announcer.message) seen.push(announcer.message)
  })
  return <LiveRegion message={announcer.message} />
}

const visible = (): string[] => seen.filter((s) => s !== '').map((s) => s.replace(/\u200B/g, ''))

function drain(steps: number): void {
  for (let i = 0; i < steps; i++) act(() => void vi.advanceTimersByTime(ANNOUNCE_GAP_MS))
}

beforeEach(() => {
  vi.useFakeTimers()
  seen.length = 0
  render(<Harness />)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useLiveAnnouncer', () => {
  it('starts empty and shows the first message at once', () => {
    expect(handle.current.message).toBe('')
    act(() => handle.current.announce('dot'))
    expect(handle.current.message).toBe('dot')
  })

  it('keeps first-in first-out order', () => {
    act(() => {
      handle.current.announce('one')
      handle.current.announce('two')
      handle.current.announce('three')
    })
    drain(5)
    expect(visible()).toEqual(['one', 'two', 'three'])
  })

  it('drops no queued item, even a large burst', () => {
    const items = Array.from({ length: 50 }, (_, i) => `m${i}`)
    act(() => {
      items.forEach((m) => handle.current.announce(m))
    })
    drain(60)
    expect(visible()).toEqual(items)
  })

  it('announces identical consecutive messages twice', () => {
    act(() => {
      handle.current.announce('dot')
      handle.current.announce('dot')
    })
    drain(3)
    expect(visible()).toEqual(['dot', 'dot'])
    const raw = seen.filter((s) => s !== '')
    expect(raw[0]).not.toBe(raw[1])
  })

  it('accepts a message after the queue has emptied', () => {
    act(() => handle.current.announce('a'))
    drain(3)
    act(() => handle.current.announce('b'))
    expect(handle.current.message.replace(/\u200B/g, '')).toBe('b')
  })
})
