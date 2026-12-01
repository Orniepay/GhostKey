import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProgressRing } from './ProgressRing'

function offsetOf(): number {
  return Number(screen.getByTestId('progress-ring-fill').getAttribute('stroke-dashoffset'))
}

describe('ProgressRing', () => {
  it.each([
    [0, 1],
    [0.5, 0.5],
    [1, 0],
  ])('fraction %s gives dash offset %s', (progress, offset) => {
    render(<ProgressRing holdProgress={progress} calm={false} />)
    expect(offsetOf()).toBeCloseTo(offset, 10)
  })

  it('clamps out-of-range progress', () => {
    const { rerender } = render(<ProgressRing holdProgress={2} calm={false} />)
    expect(offsetOf()).toBe(0)
    rerender(<ProgressRing holdProgress={-1} calm={false} />)
    expect(offsetOf()).toBe(1)
  })

  it('updates the offset on every render', () => {
    const { rerender } = render(<ProgressRing holdProgress={0.25} calm={false} />)
    expect(offsetOf()).toBeCloseTo(0.75, 10)
    rerender(<ProgressRing holdProgress={0.75} calm={false} />)
    expect(offsetOf()).toBeCloseTo(0.25, 10)
  })

  it('draws the track at 0 with opacity above 0 and at most half of the ring', () => {
    render(<ProgressRing holdProgress={0} calm={false} />)
    const track = screen.getByTestId('progress-ring-track')
    const fill = screen.getByTestId('progress-ring-fill')
    const trackOpacity = Number(track.style.opacity)
    const fillOpacity = fill.style.opacity === '' ? 1 : Number(fill.style.opacity)
    expect(trackOpacity).toBeGreaterThan(0)
    expect(trackOpacity).toBeLessThanOrEqual(fillOpacity / 2)
  })

  it('uses --glow in Halloween mode', () => {
    render(<ProgressRing holdProgress={0.5} calm={false} />)
    expect(screen.getByTestId('progress-ring-fill').style.stroke).toBe('var(--glow)')
    expect(screen.getByTestId('progress-ring-track').style.stroke).toBe('var(--glow)')
  })

  it('uses --accent in Calm mode', () => {
    render(<ProgressRing holdProgress={0.5} calm />)
    expect(screen.getByTestId('progress-ring-fill').style.stroke).toBe('var(--accent)')
    expect(screen.getByTestId('progress-ring-track').style.stroke).toBe('var(--accent)')
  })

  it('has no CSS transition on the ring', () => {
    render(<ProgressRing holdProgress={0.5} calm={false} />)
    const fill = screen.getByTestId('progress-ring-fill')
    expect(fill.style.transition).toBe('none')
    expect(fill.style.transition).not.toContain('stroke-dashoffset')
  })

  it('fills clockwise from the top', () => {
    render(<ProgressRing holdProgress={0.5} calm={false} />)
    expect(screen.getByTestId('progress-ring-fill').getAttribute('transform')).toBe(
      'rotate(-90 50 50)',
    )
  })

  it('hides the fill while the ring is empty, so no sliver shows at the top', () => {
    const { rerender } = render(<ProgressRing holdProgress={0} calm={false} />)
    expect(screen.getByTestId('progress-ring-fill').style.visibility).toBe('hidden')
    rerender(<ProgressRing holdProgress={0.01} calm={false} />)
    expect(screen.getByTestId('progress-ring-fill').style.visibility).toBe('visible')
  })

  it('draws a full ring solid, with no dash seam at the top', () => {
    const { rerender } = render(<ProgressRing holdProgress={1} calm={false} />)
    expect(screen.getByTestId('progress-ring-fill').getAttribute('stroke-dasharray')).toBeNull()
    rerender(<ProgressRing holdProgress={0.99} calm={false} />)
    expect(screen.getByTestId('progress-ring-fill').getAttribute('stroke-dasharray')).toBe('1')
  })

  it('is hidden from screen readers', () => {
    render(<ProgressRing holdProgress={0.5} calm={false} />)
    expect(screen.getByTestId('progress-ring').getAttribute('aria-hidden')).toBe('true')
  })
})
