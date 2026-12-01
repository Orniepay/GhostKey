import { readFileSync } from 'node:fs'
import { createRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAlertAudioService, type AlertAudioScheduler } from '../../services/alert-audio-service'
import { createFakeAudioContext, createFakeClock, type FakeClock } from '../../test-support/fakes'
import { LANTERN_ALERT_HELP, LANTERN_ALERT_TITLE, LanternAlert } from './LanternAlert'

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

function setup(options: { audioAvailable?: boolean; calmMode?: boolean; reducedMotion?: boolean } = {}) {
  const { audioAvailable = true, calmMode = false, reducedMotion = false } = options
  const clock = createFakeClock(1000)
  const context = createFakeAudioContext(clock)
  const scheduler = createManualScheduler(clock)
  const audio = createAlertAudioService(audioAvailable ? context : undefined, scheduler)
  const onDismiss = vi.fn<() => void>()
  const announce = vi.fn<(text: string) => void>()
  const pressButtonRef = createRef<HTMLButtonElement>()
  const view = render(
    <>
      <button ref={pressButtonRef}>Press</button>
      <LanternAlert
        onDismiss={onDismiss}
        announce={announce}
        audio={audio}
        calmMode={calmMode}
        reducedMotion={reducedMotion}
        pressButtonRef={pressButtonRef}
      />
    </>,
  )
  return { clock, context, scheduler, onDismiss, announce, pressButtonRef, view }
}

function cssRule(selector: string): string {
  const css = readFileSync('src/features/sos/LanternAlert.css', 'utf8')
  const escaped = selector.replace(/[.\\]/g, '\\$&')
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''
}

function fontPx(selector: string): number {
  return Number(/font-size:\s*([\d.]+)rem/.exec(cssRule(selector))?.[1]) * 16
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('LanternAlert', () => {
  it('has role alert and shows both texts', () => {
    setup()
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText(LANTERN_ALERT_TITLE).textContent).toBe('SOS alert is on')
    expect(screen.getByText(LANTERN_ALERT_HELP).textContent).toBe(
      'Show this screen to a caregiver. This alert is only on this device.',
    )
  })

  it('sizes text at 48px and 24px or more and covers the viewport', () => {
    expect(fontPx('.lantern-alert__title')).toBeGreaterThanOrEqual(48)
    expect(fontPx('.lantern-alert__help')).toBeGreaterThanOrEqual(24)
    const rule = cssRule('.lantern-alert')
    expect(rule).toContain('position: fixed')
    expect(rule).toContain('inset: 0')
  })

  it('does not say anyone was notified', () => {
    setup()
    const text = screen.getByRole('alert').textContent ?? ''
    expect(text).not.toMatch(/notified|sent to|contacted|help is coming|on the way/i)
  })

  it('focuses the dismiss button on open', () => {
    setup()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Dismiss SOS alert' }))
    expect(cssRule('.lantern-alert--halloween .lantern-alert__button:focus-visible')).toContain('outline: 4px')
  })

  it('uses only CSS variables for colors', () => {
    const css = readFileSync('src/features/sos/LanternAlert.css', 'utf8')
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
  })

  it('dismisses with the button, stops the tone within 200 ms, and returns focus', () => {
    const { clock, context, scheduler, onDismiss, pressButtonRef } = setup()
    scheduler.advance(100)
    const dismissedAt = clock.now()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss SOS alert' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(context.toneStops.at(-1)).toBeLessThanOrEqual(dismissedAt + 200)
    const count = context.toneStarts.length
    scheduler.advance(5000)
    expect(context.toneStarts.length).toBe(count)
    expect(document.activeElement).toBe(pressButtonRef.current)
  })

  it('does not activate with Space', () => {
    const { onDismiss } = setup()
    const button = screen.getByRole('button', { name: 'Dismiss SOS alert' })
    expect(fireEvent.keyDown(button, { key: ' ' })).toBe(false)
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('starts the tone within 500 ms and announces the alert', () => {
    const { context, scheduler, announce } = setup()
    scheduler.advance(500)
    expect(context.toneStarts.length).toBeGreaterThanOrEqual(1)
    expect(context.toneStarts[0].atMs - 1000).toBeLessThanOrEqual(500)
    expect(announce).toHaveBeenCalledWith('Alert on')
    expect(announce).not.toHaveBeenCalledWith('Sound is not available')
  })

  it('stops the tone when removed', () => {
    const { context, view } = setup()
    view.unmount()
    expect(context.toneStops.length).toBeGreaterThanOrEqual(1)
  })

  it('still shows everything and announces when audio is not available', () => {
    const { announce } = setup({ audioAvailable: false })
    expect(screen.getByText(LANTERN_ALERT_TITLE)).toBeTruthy()
    expect(screen.getByText(LANTERN_ALERT_HELP)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dismiss SOS alert' })).toBeTruthy()
    expect(announce).toHaveBeenCalledWith('Sound is not available')
  })

  it('has no time limit and at most 2 tone starts per second', () => {
    const { context, scheduler } = setup()
    scheduler.advance(6 * 60 * 60 * 1000)
    expect(screen.getByRole('alert')).toBeTruthy()
    const starts = context.toneStarts.map((s) => s.atMs)
    for (let i = 0; i + 2 < starts.length; i += 1) {
      expect(starts[i + 2] - starts[i]).toBeGreaterThanOrEqual(1000)
    }
  })

  it('shows the glow only in Halloween mode, and steady when motion is reduced', () => {
    const halloween = setup()
    expect(document.querySelector('.lantern-alert__glow')).not.toBeNull()
    expect(screen.getByRole('alert').className).not.toContain('lantern-alert--steady')
    halloween.view.unmount()

    const reduced = setup({ reducedMotion: true })
    expect(screen.getByRole('alert').className).toContain('lantern-alert--steady')
    reduced.view.unmount()

    setup({ calmMode: true })
    expect(document.querySelector('.lantern-alert__glow')).toBeNull()
    expect(screen.getByRole('alert').className).toContain('lantern-alert--calm')
    expect(screen.getByRole('alert').className).toContain('lantern-alert--steady')
  })

  it('animates only opacity with a period of at least 2 seconds', () => {
    expect(cssRule('.lantern-alert__glow')).toMatch(/animation:\s*lantern-alert-glow\s+([\d.]+)s/)
    const seconds = Number(/animation:\s*lantern-alert-glow\s+([\d.]+)s/.exec(cssRule('.lantern-alert__glow'))?.[1])
    expect(seconds).toBeGreaterThanOrEqual(2)
    const css = readFileSync('src/features/sos/LanternAlert.css', 'utf8')
    const keyframes = /@keyframes lantern-alert-glow\s*\{([\s\S]*?\})\s*\}/.exec(css)?.[1] ?? ''
    expect(keyframes).toContain('opacity')
    expect(keyframes).not.toMatch(/transform|scale|translate/)
  })

  it('makes no network call', () => {
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss SOS alert' }))
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('LanternAlert glow properties', () => {
  // Feature: main-screen, Property 21: The lantern glow cycles smoothly with a period of at least 2 seconds and never flashes more than 3 times per second, and is perfectly steady under reduced motion or calm mode
  // Validates: Requirements 14.8, 14.9
  it('Property 21: glow is slow and opacity-only, and steady under reduced motion or calm mode', () => {
    const css = readFileSync('src/features/sos/LanternAlert.css', 'utf8')
    const period = Number(/animation:\s*lantern-alert-glow\s+([\d.]+)s/.exec(cssRule('.lantern-alert__glow'))?.[1])
    const keyframes = /@keyframes lantern-alert-glow\s*\{([\s\S]*?\})\s*\}/.exec(css)?.[1] ?? ''
    const steadyRule = cssRule('.lantern-alert--steady .lantern-alert__glow')

    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.integer({ min: 0, max: 10 * 60 * 1000 }),
        (calmMode, reducedMotion, elapsedMs) => {
          const { scheduler, view } = setup({ calmMode, reducedMotion })
          scheduler.advance(elapsedMs)
          const alert = screen.getByRole('alert')
          const glow = document.querySelector('.lantern-alert__glow')

          // The cycle is at least 2 s, so at most 0.5 cycles (flashes) per second, below the limit of 3.
          expect(period).toBeGreaterThanOrEqual(2)
          expect(1 / period).toBeLessThanOrEqual(3)
          expect(keyframes).toContain('opacity')
          expect(keyframes).not.toMatch(/transform|scale|translate/)

          if (calmMode) {
            expect(glow).toBeNull()
            expect(alert.className).toContain('lantern-alert--steady')
          } else if (reducedMotion) {
            expect(glow).not.toBeNull()
            expect(alert.className).toContain('lantern-alert--steady')
            expect(steadyRule).toContain('animation: none')
          } else {
            expect(glow).not.toBeNull()
            expect(alert.className).not.toContain('lantern-alert--steady')
          }
          view.unmount()
        },
      ),
      { numRuns: 100 },
    )
  })
})
