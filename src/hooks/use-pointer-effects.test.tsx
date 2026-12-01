import { act, render, screen } from '@testing-library/react'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAGNET_LIMIT_PX, MAGNET_STRENGTH, magnetOffset, usePointerEffects } from './use-pointer-effects'

function Harness({ enabled }: { enabled: boolean }) {
  usePointerEffects(enabled)
  return (
    <div>
      <div className="app__lantern" data-testid="lantern" />
      <section className="glass" data-testid="glass">
        <button type="button" data-magnetic="" data-testid="magnet">
          Go
        </button>
      </section>
    </div>
  )
}

/** jsdom has no PointerEvent constructor, so a mouse event carries the pointer type. */
function move(target: Element, pointerType: string, x = 40, y = 30): void {
  const event = new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: y })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  act(() => {
    target.dispatchEvent(event)
  })
}

// Validates: Requirements 20.2, 20.3
describe('usePointerEffects', () => {
  it('moves the lantern, lights the glass, and pulls a magnetic control for a mouse', () => {
    render(<Harness enabled />)
    move(screen.getByTestId('magnet'), 'mouse')
    const lantern = screen.getByTestId('lantern')
    expect(lantern.style.getPropertyValue('--lantern-x')).toBe('40px')
    expect(lantern.style.getPropertyValue('--lantern-y')).toBe('30px')
    expect(lantern.getAttribute('data-on')).toBe('true')
    const glass = screen.getByTestId('glass')
    expect(glass.getAttribute('data-spot')).toBe('on')
    expect(glass.style.getPropertyValue('--spot-x')).toBe('40px')
    const magnet = screen.getByTestId('magnet')
    expect(magnet.style.getPropertyValue('--magnet-x')).toBe(`${magnetOffset(40)}px`)
    expect(magnet.style.getPropertyValue('--magnet-y')).toBe(`${magnetOffset(30)}px`)
  })

  it('ignores touch and pen pointers', () => {
    render(<Harness enabled />)
    for (const type of ['touch', 'pen']) move(screen.getByTestId('magnet'), type)
    expect(screen.getByTestId('lantern').getAttribute('data-on')).toBeNull()
    expect(screen.getByTestId('glass').getAttribute('data-spot')).toBeNull()
    expect(screen.getByTestId('magnet').style.getPropertyValue('--magnet-x')).toBe('')
  })

  it('does nothing while turned off (Calm mode or reduced motion)', () => {
    render(<Harness enabled={false} />)
    move(screen.getByTestId('magnet'), 'mouse')
    expect(screen.getByTestId('lantern').getAttribute('data-on')).toBeNull()
    expect(screen.getByTestId('glass').getAttribute('data-spot')).toBeNull()
  })

  it('removes every effect when it is turned off', () => {
    const { rerender } = render(<Harness enabled />)
    move(screen.getByTestId('magnet'), 'mouse')
    rerender(<Harness enabled={false} />)
    expect(screen.getByTestId('lantern').getAttribute('data-on')).toBeNull()
    expect(screen.getByTestId('glass').getAttribute('data-spot')).toBeNull()
    expect(screen.getByTestId('magnet').style.getPropertyValue('--magnet-x')).toBe('')
  })

  it('releases the magnet when the mouse leaves the control', () => {
    render(<Harness enabled />)
    move(screen.getByTestId('magnet'), 'mouse')
    move(screen.getByTestId('glass'), 'mouse', 5, 5)
    expect(screen.getByTestId('magnet').style.getPropertyValue('--magnet-x')).toBe('')
  })
})

describe('magnetOffset', () => {
  // Validates: Requirement 20.2
  it('follows the pointer a little and never more than the limit', () => {
    expect(magnetOffset(10)).toBeCloseTo(10 * MAGNET_STRENGTH, 5)
    expect(magnetOffset(1000)).toBe(MAGNET_LIMIT_PX)
    expect(magnetOffset(-1000)).toBe(-MAGNET_LIMIT_PX)
    fc.assert(
      fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true }), (delta) => {
        const offset = magnetOffset(delta)
        expect(Math.abs(offset)).toBeLessThanOrEqual(MAGNET_LIMIT_PX)
        if (delta > 0) expect(offset).toBeGreaterThanOrEqual(0)
        if (delta < 0) expect(offset).toBeLessThanOrEqual(0)
      }),
      { numRuns: 200 },
    )
  })
})
