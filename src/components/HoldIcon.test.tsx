import { act, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SwitchMode } from '../core/morse'
import { HoldIcon, HoldIconBoundary } from './HoldIcon'
import type { HoldIconProps } from './HoldIcon'

const idle: HoldIconProps = {
  holdProgress: 0,
  isDash: false,
  heldCount: 0,
  mode: 'one-switch',
  calmMode: false,
  reducedMotion: false,
}

function held(overrides: Partial<HoldIconProps> = {}): HoldIconProps {
  return { ...idle, heldCount: 1, ...overrides }
}

function opacityOf(testId: string): string {
  return screen.getByTestId(testId).style.opacity
}

const sourceDir = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(resolve(sourceDir, 'HoldIcon.tsx'), 'utf8')

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('HoldIcon layers', () => {
  it('draws body and face layers at the same size', () => {
    render(<HoldIcon {...idle} />)
    for (const [body, face] of [
      ['pumpkin-body', 'pumpkin-face-lit'],
      ['ghost-body', 'ghost-face'],
    ]) {
      const b = screen.getByTestId(body)
      const f = screen.getByTestId(face)
      expect(b.getAttribute('width')).toBe(f.getAttribute('width'))
      expect(b.getAttribute('height')).toBe(f.getAttribute('height'))
    }
  })

  it('draws each PNG at three quarters of its pixel width, never larger than the file', () => {
    render(<HoldIcon {...idle} />)
    const canvas = screen.getByTestId('hold-icon-canvas')
    expect(Number(canvas.getAttribute('width'))).toBe((256 * 3) / 4)
    expect(Number(canvas.getAttribute('height'))).toBe((256 * 3) / 4)
  })

  it('shows the lit face at opacity 1 while held and 0 otherwise', () => {
    const { rerender } = render(<HoldIcon {...idle} />)
    expect(opacityOf('pumpkin-face-lit-layer')).toBe('0')
    expect(opacityOf('lit-glow')).toBe('0')
    rerender(<HoldIcon {...held()} />)
    expect(opacityOf('pumpkin-face-lit-layer')).toBe('1')
    expect(opacityOf('lit-glow')).toBe('1')
    rerender(<HoldIcon {...idle} />)
    expect(opacityOf('pumpkin-face-lit-layer')).toBe('0')
  })

  it('uses 0 ms fades with reduced motion and in calm mode', () => {
    const { rerender } = render(<HoldIcon {...idle} />)
    expect(screen.getByTestId('hold-icon').dataset.fadeMs).toBe('250')
    expect(Number(screen.getByTestId('hold-icon').dataset.litFadeMs)).toBeGreaterThanOrEqual(100)
    expect(Number(screen.getByTestId('hold-icon').dataset.litFadeMs)).toBeLessThanOrEqual(300)
    rerender(<HoldIcon {...idle} reducedMotion />)
    expect(screen.getByTestId('hold-icon').dataset.fadeMs).toBe('0')
    expect(screen.getByTestId('hold-icon').dataset.litFadeMs).toBe('0')
    rerender(<HoldIcon {...idle} calmMode />)
    expect(screen.getByTestId('hold-icon').dataset.fadeMs).toBe('0')
  })
})

describe('HoldIcon pumpkin, ghost, and glow', () => {
  it('swaps the pumpkin for the ghost if and only if isDash', () => {
    const { rerender } = render(<HoldIcon {...held({ holdProgress: 0.99 })} />)
    expect(screen.getByTestId('hold-icon').dataset.icon).toBe('pumpkin')
    expect(opacityOf('ghost-layer')).toBe('0')
    rerender(<HoldIcon {...held({ holdProgress: 1, isDash: true })} />)
    expect(screen.getByTestId('hold-icon').dataset.icon).toBe('ghost')
    expect(opacityOf('ghost-layer')).toBe('1')
    expect(opacityOf('pumpkin-layer')).toBe('0')
    expect(opacityOf('ghost-glow')).toBe('1')
  })

  it('keeps the pumpkin after an early release and never shows the ghost', () => {
    const { rerender } = render(<HoldIcon {...held({ holdProgress: 0.5 })} />)
    rerender(<HoldIcon {...idle} />)
    expect(opacityOf('ghost-layer')).toBe('0')
    expect(opacityOf('ghost-glow')).toBe('0')
    expect(opacityOf('pumpkin-layer')).toBe('1')
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(opacityOf('ghost-glow')).toBe('0')
  })

  it('keeps the Ghost_Glow for 500 ms after a dash release', () => {
    const { rerender } = render(<HoldIcon {...held({ holdProgress: 1, isDash: true })} />)
    rerender(<HoldIcon {...idle} />)
    expect(opacityOf('ghost-glow')).toBe('1')
    act(() => {
      vi.advanceTimersByTime(499)
    })
    expect(opacityOf('ghost-glow')).toBe('1')
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(opacityOf('ghost-glow')).toBe('0')
    expect(opacityOf('pumpkin-layer')).toBe('1')
  })

  it('stops the release animation when a new press starts at progress 0', () => {
    const { rerender } = render(<HoldIcon {...held({ holdProgress: 1, isDash: true })} />)
    rerender(<HoldIcon {...idle} />)
    act(() => {
      vi.advanceTimersByTime(200)
    })
    rerender(<HoldIcon {...held({ holdProgress: 0 })} />)
    expect(opacityOf('ghost-glow')).toBe('0')
    expect(opacityOf('pumpkin-layer')).toBe('1')
    expect(screen.getByTestId('hold-icon').dataset.progress).toBe('0')
  })

  it('merges a fourth dark-to-lit change inside one second', () => {
    const { rerender } = render(<HoldIcon {...idle} />)
    for (let i = 0; i < 3; i += 1) {
      rerender(<HoldIcon {...held()} />)
      expect(opacityOf('pumpkin-face-lit-layer')).toBe('1')
      rerender(<HoldIcon {...idle} />)
    }
    rerender(<HoldIcon {...held()} />)
    expect(opacityOf('pumpkin-face-lit-layer')).toBe('0')
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(opacityOf('pumpkin-face-lit-layer')).toBe('1')
  })

  it.each<SwitchMode>(['two-switch', 'three-switch'])(
    'in %s mode shows no ring, a lit pumpkin for dot, and the ghost with glow for dash',
    (mode) => {
      const { rerender } = render(<HoldIcon {...held({ mode })} />)
      expect(screen.queryByTestId('progress-ring')).toBeNull()
      expect(opacityOf('pumpkin-face-lit-layer')).toBe('1')
      expect(opacityOf('ghost-layer')).toBe('0')
      rerender(<HoldIcon {...held({ mode, isDash: true })} />)
      expect(opacityOf('ghost-layer')).toBe('1')
      expect(opacityOf('ghost-glow')).toBe('1')
    },
  )

  it('draws no glow layers in calm mode and shows the dot then the dash mark', () => {
    const { rerender } = render(<HoldIcon {...held({ calmMode: true, holdProgress: 0.5 })} />)
    expect(screen.queryByTestId('lit-glow')).toBeNull()
    expect(screen.queryByTestId('ghost-glow')).toBeNull()
    expect(screen.getByTestId('calm-mark').dataset.mark).toBe('dot')
    expect(screen.getByTestId('hold-icon').dataset.held).toBe('true')
    expect(screen.getByTestId('progress-ring')).toBeTruthy()
    rerender(<HoldIcon {...held({ calmMode: true, holdProgress: 1, isDash: true })} />)
    expect(screen.getByTestId('calm-mark').dataset.mark).toBe('dash')
  })
})

describe('HoldIcon Angel_Piece', () => {
  it.each([
    [0, '0'],
    [0.5, '0.5'],
    [1, '1'],
  ])('offset at progress %s is %s, and opacity is 1 below 1', (progress, offset) => {
    render(<HoldIcon {...held({ holdProgress: progress })} />)
    const icon = screen.getByTestId('hold-icon')
    expect(icon.dataset.angelOffset).toBe(offset)
    expect(icon.dataset.angelOpacity).toBe(progress < 1 ? '1' : '0')
    expect(screen.getByTestId('angel-piece').style.transform).toContain('translateY(')
  })

  it('is hidden from screen readers', () => {
    render(<HoldIcon {...held({ holdProgress: 0.3 })} />)
    expect(screen.getByTestId('angel-piece').getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByTestId('progress-ring').getAttribute('aria-hidden')).toBe('true')
  })

  it.each([
    ['calm mode', { calmMode: true }],
    ['reduced motion', { reducedMotion: true }],
    ['two-switch mode', { mode: 'two-switch' as SwitchMode }],
    ['three-switch mode', { mode: 'three-switch' as SwitchMode }],
  ])('draws no Angel_Piece in %s', (_name, overrides) => {
    render(<HoldIcon {...held({ holdProgress: 0.5, ...overrides })} />)
    expect(screen.queryByTestId('angel-piece')).toBeNull()
    expect(screen.getByTestId('hold-icon').dataset.angelOpacity).toBe('0')
  })

  it('has one ANGEL_PIECE_PATH naming the file, and a PLACEHOLDER(design) comment in the source', () => {
    expect(source).toContain('// PLACEHOLDER(design): replace with pumpkin-halo-wings-top.svg')
    expect(source.match(/const ANGEL_PIECE_PATH/g)).toHaveLength(1)
    expect(source.match(/pumpkin-halo-wings-top\.svg/g)?.length).toBeGreaterThanOrEqual(1)
  })

  it('shows the placeholder shape when the Angel_Piece file fails to load', () => {
    render(<HoldIcon {...held({ holdProgress: 0.2 })} />)
    fireEvent.error(screen.getByTestId('angel-piece-image'))
    expect(screen.getByTestId('angel-piece-placeholder')).toBeTruthy()
    expect(screen.getByTestId('pumpkin-body')).toBeTruthy()
  })

  it('only reads from src/assets and never writes to it', () => {
    expect(source).not.toMatch(/writeFile|appendFile|unlink/)
    expect(source).toContain("'../assets/icons/pumpkin-body.png'")
  })
})

describe('HoldIcon failures', () => {
  it('replaces only the failed image and names it in a text label', () => {
    render(<HoldIcon {...idle} />)
    fireEvent.error(screen.getByTestId('pumpkin-body'))
    expect(screen.getByTestId('pumpkin-body-placeholder')).toBeTruthy()
    expect(screen.getByTestId('pumpkin-face-lit')).toBeTruthy()
    expect(screen.getByTestId('hold-icon-missing').textContent).toContain('pumpkin body')
    fireEvent.error(screen.getByTestId('ghost-face'))
    expect(screen.getByTestId('ghost-face-placeholder')).toBeTruthy()
    expect(screen.getByTestId('ghost-body')).toBeTruthy()
  })

  it('shows a calm mark placeholder when the mark file fails', () => {
    const { container } = render(<HoldIcon {...idle} calmMode />)
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(screen.getByTestId('calm-mark-placeholder')).toBeTruthy()
  })

  it('shows a plain fallback for the whole icon when rendering throws', () => {
    function Boom(): never {
      throw new Error('boom')
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(
      <HoldIconBoundary>
        <Boom />
      </HoldIconBoundary>,
    )
    spy.mockRestore()
    expect(screen.getByTestId('hold-icon-fallback')).toBeTruthy()
  })
})

import fc from 'fast-check'
import { computeHoldProgress } from '../core/morse/hold-progress'

describe('HoldIcon drawn progress', () => {
  // Feature: main-screen, Property 7: The Hold_Icon's drawn progress always equals computeHoldProgress's result
  // Validates: Requirements 3.1, 3.2, 5.7, 5.10, 19.7
  it('draws exactly what computeHoldProgress returns, and shows the ghost only for a dash', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000 }),
        fc.integer({ min: 0, max: 5_000 }),
        fc.integer({ min: 1, max: 2_000 }),
        (pressStartMs, elapsedMs, dashLimitMs) => {
          const { holdProgress, isDash } = computeHoldProgress(
            pressStartMs,
            pressStartMs + elapsedMs,
            dashLimitMs,
          )
          const { unmount } = render(<HoldIcon {...held({ holdProgress, isDash })} />)
          const icon = screen.getByTestId('hold-icon')
          const progressOk = Number(icon.dataset.progress) === holdProgress
          const iconOk = icon.dataset.icon === (isDash ? 'ghost' : 'pumpkin')
          const ghostOk = opacityOf('ghost-layer') === (isDash ? '1' : '0')
          unmount()
          return progressOk && iconOk && ghostOk
        },
      ),
      { numRuns: 100 },
    )
  })
})
