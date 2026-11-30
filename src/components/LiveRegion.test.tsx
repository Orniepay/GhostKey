import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LiveRegion } from './LiveRegion'

describe('LiveRegion', () => {
  it('renders one polite status region with the message', () => {
    render(<LiveRegion message="dot" />)
    const regions = screen.getAllByRole('status')
    expect(regions).toHaveLength(1)
    expect(regions[0].getAttribute('aria-live')).toBe('polite')
    expect(regions[0].textContent).toBe('dot')
  })

  it('is hidden visually but not from screen readers', () => {
    render(<LiveRegion message="dash" />)
    const region = screen.getByRole('status')
    expect(region.style.position).toBe('absolute')
    expect(region.style.overflow).toBe('hidden')
    expect(region.style.width).toBe('1px')
    expect(region.style.display).not.toBe('none')
    expect(region.style.visibility).not.toBe('hidden')
    expect(region.hasAttribute('aria-hidden')).toBe(false)
    expect(region.hasAttribute('hidden')).toBe(false)
  })

  it('uses no color values', () => {
    render(<LiveRegion message="x" />)
    const region = screen.getByRole('status')
    expect(region.style.color).toBe('')
    expect(region.style.backgroundColor).toBe('')
  })
})
