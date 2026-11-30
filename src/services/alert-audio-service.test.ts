import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  createFakeAudioContext,
  createFakeClock,
  type FakeClock,
} from '../test-support/fakes'
import {
  ALERT_TONE_REPEAT_MS,
  createAlertAudioService,
  type AlertAudioScheduler,
  type AudioContextLike,
} from './alert-audio-service'

/** A scheduler driven by the fake clock. No real timers. */
function createManualScheduler(clock: FakeClock): AlertAudioScheduler & { advance(ms: number): void } {
  let nextId = 1
  const pending = new Map<number, { at: number; callback: () => void }>()
  return {
    setTimeout(callback, ms) {
      const id = nextId++
      pending.set(id, { at: clock.now() + ms, callback })
      return id
    },
    clearTimeout(handle) {
      pending.delete(handle as number)
    },
    advance(ms) {
      const target = clock.now() + ms
      for (;;) {
        let dueId: number | undefined
        let dueAt = Infinity
        for (const [id, entry] of pending) {
          if (entry.at <= target && entry.at < dueAt) {
            dueId = id
            dueAt = entry.at
          }
        }
        if (dueId === undefined) break
        const entry = pending.get(dueId)
        pending.delete(dueId)
        clock.set(dueAt)
        entry?.callback()
      }
      clock.set(target)
    },
  }
}

function setup() {
  const clock = createFakeClock(1000)
  const context = createFakeAudioContext(clock)
  const scheduler = createManualScheduler(clock)
  const service = createAlertAudioService(context, scheduler)
  return { clock, context, scheduler, service }
}

// Feature: main-screen, Property 20: The alert tone never repeats more than twice per second, for any duration the alert is shown
// Validates: Requirements 14.7
describe('property: alert tone repeat limit', () => {
  const SIX_HOURS_MS = 6 * 60 * 60 * 1000

  it('starts at most 2 tones in any sliding 1000 ms window, for any duration', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: 0, max: 120_000 }),
          fc.integer({ min: 120_000, max: SIX_HOURS_MS }),
          fc.constant(SIX_HOURS_MS),
        ),
        fc.integer({ min: 1, max: 5000 }),
        (duration, chunk) => {
          const { context, scheduler, service } = setup()
          service.start()
          // Advance in random-sized steps so the schedule is exercised at many offsets.
          const step = Math.max(chunk, Math.ceil(duration / 2000))
          let elapsed = 0
          while (elapsed < duration) {
            const next = Math.min(step, duration - elapsed)
            scheduler.advance(next)
            elapsed += next
          }
          service.stop()

          const starts = context.toneStarts.map((s) => s.atMs).sort((a, b) => a - b)
          // Any 3 consecutive starts must span at least 1000 ms, so no 1000 ms window holds 3.
          for (let i = 0; i + 2 < starts.length; i += 1) {
            if (starts[i + 2] - starts[i] < 1000) return false
          }
          return true
        },
      ),
      { numRuns: 100 },
    )
  })
})

describe('alert audio service', () => {
  it('plays the first tone within 500 ms of start()', () => {
    const { context, scheduler, service } = setup()
    service.start()
    scheduler.advance(500)
    expect(context.toneStarts.length).toBeGreaterThanOrEqual(1)
    expect(context.toneStarts[0].atMs - 1000).toBeLessThanOrEqual(500)
  })

  it('repeats every 600 ms with no end', () => {
    const { context, scheduler, service } = setup()
    service.start()
    scheduler.advance(60_000)
    const starts = context.toneStarts.map((s) => s.atMs)
    expect(starts.length).toBe(101)
    for (let i = 1; i < starts.length; i += 1) {
      expect(starts[i] - starts[i - 1]).toBe(ALERT_TONE_REPEAT_MS)
    }
  })

  it('starts at most 2 tones in any 1000 ms window', () => {
    const { context, scheduler, service } = setup()
    service.start()
    scheduler.advance(10_000)
    const starts = context.toneStarts.map((s) => s.atMs)
    for (const t of starts) {
      expect(starts.filter((s) => s >= t && s < t + 1000).length).toBeLessThanOrEqual(2)
    }
  })

  it('stop() stops the tone within 200 ms and plays no further tones', () => {
    const { clock, context, scheduler, service } = setup()
    service.start()
    scheduler.advance(100)
    const stopCalledAt = clock.now()
    service.stop()
    expect(context.toneStops.at(-1)).toBeLessThanOrEqual(stopCalledAt + 200)
    const count = context.toneStarts.length
    scheduler.advance(5000)
    expect(context.toneStarts.length).toBe(count)
  })

  it('can start again after stop()', () => {
    const { context, scheduler, service } = setup()
    service.start()
    service.stop()
    service.start()
    scheduler.advance(0)
    expect(context.toneStarts.length).toBe(2)
  })

  it('calling start() twice does not double the tones', () => {
    const { context, service } = setup()
    service.start()
    service.start()
    expect(context.toneStarts.length).toBe(1)
  })

  it('reports available with a context', () => {
    expect(setup().service.isAvailable()).toBe(true)
  })

  it('reports unavailable without a context and does not throw', () => {
    const service = createAlertAudioService(undefined)
    expect(service.isAvailable()).toBe(false)
    expect(() => {
      service.start()
      service.stop()
    }).not.toThrow()
  })

  it('does not throw when the context fails', () => {
    const broken: AudioContextLike = {
      currentTime: 0,
      destination: {},
      createOscillator() {
        throw new Error('no audio')
      },
    }
    const clock = createFakeClock()
    const scheduler = createManualScheduler(clock)
    const service = createAlertAudioService(broken, scheduler)
    expect(() => {
      service.start()
      scheduler.advance(2000)
      service.stop()
    }).not.toThrow()
  })
})
