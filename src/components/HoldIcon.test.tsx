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

/** Test ids of the halo and wings files drawn at opacity 1 in the Angel_Piece, in drawing order. */
function shownAngelArt(): string[] {
  return [...screen.getByTestId('angel-piece').querySelectorAll('image')]
    .filter((image) => image.style.opacity === '1')
    .map((image) => image.getAttribute('data-testid') ?? '')
}

/** Opacity of every halo and wings file in the Angel_Piece, by test id. */
function angelArtOpacities(): Record<string, number> {
  const out: Record<string, number> = {}
  for (const image of screen.getByTestId('angel-piece').querySelectorAll('image')) {
    out[image.getAttribute('data-testid') ?? ''] = Number(image.style.opacity)
  }
  return out
}

describe('HoldIcon Angel_Piece', () => {
  it.each([
    [0, '0', 'halo-default', 'wings-middle'],
    [0.12, '0', 'halo-default', 'wings-middle'],
    [0.375, '1', 'halo-top', 'wings-top'],
    [0.625, '2', 'halo-middle', 'wings-middle'],
    [0.875, '3', 'halo-bottom', 'wings-bottom'],
    [0.99, '3', 'halo-bottom', 'wings-bottom'],
  ])('at progress %s shows frame %s (%s and %s) alone at full opacity', (progress, frame, halo, wings) => {
    render(<HoldIcon {...held({ holdProgress: progress })} />)
    const icon = screen.getByTestId('hold-icon')
    expect(icon.dataset.angelFrame).toBe(frame)
    expect(icon.dataset.angelOpacity).toBe('1')
    expect(screen.getByTestId('angel-piece').style.opacity).toBe('1')
    expect(shownAngelArt()).toEqual([halo, wings])
  })

  it.each([
    [0.25, ['halo-default', 'halo-top'], ['wings-middle', 'wings-top']],
    [0.5, ['halo-top', 'halo-middle'], ['wings-top', 'wings-middle']],
    [0.75, ['halo-middle', 'halo-bottom'], ['wings-middle', 'wings-bottom']],
  ])('at the boundary %s fades half way between two frames', (progress, halos, wings) => {
    render(<HoldIcon {...held({ holdProgress: progress })} />)
    const opacity = angelArtOpacities()
    for (const [id, value] of Object.entries(opacity)) {
      expect(value, id).toBe([...halos, ...wings].includes(id) ? 0.5 : 0)
    }
  })

  it('keeps the halo and the wings at a total opacity of 1 at every progress below 1', () => {
    for (let i = 0; i < 100; i += 1) {
      const { unmount } = render(<HoldIcon {...held({ holdProgress: i / 100 })} />)
      const opacity = angelArtOpacities()
      const sum = (prefix: string) =>
        Object.entries(opacity)
          .filter(([id]) => id.startsWith(prefix))
          .reduce((total, [, value]) => total + value, 0)
      expect(sum('halo-')).toBeCloseTo(1, 9)
      expect(sum('wings-')).toBeCloseTo(1, 9)
      unmount()
    }
  })

  it('keeps the halo at the bottom and fades it out when the press becomes a dash', () => {
    render(<HoldIcon {...held({ holdProgress: 1, isDash: true })} />)
    const icon = screen.getByTestId('hold-icon')
    expect(icon.dataset.angelFrame).toBe('3')
    expect(icon.dataset.angelOpacity).toBe('0')
    expect(screen.getByTestId('angel-piece').style.opacity).toBe('0')
    expect(screen.getByTestId('angel-piece').getAttribute('class')).not.toContain('hold-icon__angel--shown')
    expect(shownAngelArt()).toEqual(['halo-bottom', 'wings-bottom'])
  })

  it('keeps the bottom frame while the ghost shows after a dash release, then goes back to the start', () => {
    const { rerender } = render(<HoldIcon {...held({ holdProgress: 1, isDash: true })} />)
    rerender(<HoldIcon {...idle} />)
    expect(opacityOf('ghost-layer')).toBe('1')
    expect(screen.getByTestId('hold-icon').dataset.angelFrame).toBe('3')
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(opacityOf('ghost-layer')).toBe('0')
    expect(screen.getByTestId('hold-icon').dataset.angelFrame).toBe('0')
  })

  it('goes back to the start frame and fades out after an early release', () => {
    const { rerender } = render(<HoldIcon {...held({ holdProgress: 0.6 })} />)
    expect(screen.getByTestId('angel-piece').getAttribute('class')).toContain('hold-icon__angel--shown')
    rerender(<HoldIcon {...idle} />)
    const piece = screen.getByTestId('angel-piece')
    expect(screen.getByTestId('hold-icon').dataset.angelFrame).toBe('0')
    expect(screen.getByTestId('hold-icon').dataset.angelOpacity).toBe('0')
    expect(piece.style.opacity).toBe('0')
    expect(piece.getAttribute('class')).not.toContain('hold-icon__angel--shown')
  })

  it('shows the start frame at once when a new press starts during the fade-out', () => {
    const { rerender } = render(<HoldIcon {...held({ holdProgress: 0.8 })} />)
    rerender(<HoldIcon {...idle} />)
    rerender(<HoldIcon {...held({ holdProgress: 0 })} />)
    expect(screen.getByTestId('hold-icon').dataset.angelFrame).toBe('0')
    expect(screen.getByTestId('angel-piece').style.opacity).toBe('1')
    expect(screen.getByTestId('angel-piece').getAttribute('class')).toContain('hold-icon__angel--shown')
  })

  it('draws every halo and wings file once, on the pumpkin canvas, with no transform', () => {
    render(<HoldIcon {...held({ holdProgress: 0.3 })} />)
    const images = [...screen.getByTestId('angel-piece').querySelectorAll('image')]
    expect(images.map((image) => image.getAttribute('data-testid'))).toEqual([
      'halo-default',
      'halo-top',
      'halo-middle',
      'halo-bottom',
      'wings-top',
      'wings-middle',
      'wings-bottom',
    ])
    expect(new Set(images.map((image) => image.getAttribute('href'))).size).toBe(7)
    for (const image of images) {
      expect(image.getAttribute('x')).toBe('0')
      expect(image.getAttribute('y')).toBe('0')
      expect(image.getAttribute('width')).toBe('256')
      expect(image.getAttribute('height')).toBe('256')
    }
    expect(screen.getByTestId('angel-piece').style.transform).toBe('')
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

  it('names the frames in one ANGEL_FRAMES table, each art file once, with a PLACEHOLDER(design) comment', () => {
    expect(source).toContain('// PLACEHOLDER(design):')
    expect(source.match(/const ANGEL_FRAMES\b/g)).toHaveLength(1)
    for (const file of [
      'halo-default.svg',
      'halo-top.svg',
      'halo-middle.svg',
      'halo-bottom.svg',
      'wing-top.svg',
      'wing-middle.svg',
      'wing-bottom.svg',
    ]) {
      expect(source.split(`'../assets/icons/${file}'`).length - 1, file).toBe(1)
    }
    expect(source).not.toContain('pumpkin-halo-wings-top.svg')
  })

  it.each(['halo-top', 'wings-bottom'])(
    'shows the placeholder shape when the %s file fails to load',
    (testId) => {
      render(<HoldIcon {...held({ holdProgress: 0.2 })} />)
      fireEvent.error(screen.getByTestId(testId))
      expect(screen.getByTestId('angel-piece-placeholder')).toBeTruthy()
      expect(screen.queryByTestId('halo-default')).toBeNull()
      expect(screen.getByTestId('pumpkin-body')).toBeTruthy()
      expect(screen.queryByTestId('hold-icon-missing')).toBeNull()
    },
  )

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
