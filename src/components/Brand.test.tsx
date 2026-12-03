import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ghostBody from '../assets/icons/ghost-body.png'
import ghostFace from '../assets/icons/ghost-face.svg'
import { Brand, BRAND_NAME } from './Brand'

describe('Brand', () => {
  it('is one heading named Ghost Key', () => {
    render(<Brand />)
    expect(screen.getByRole('heading', { name: BRAND_NAME })).toBeTruthy()
    expect(BRAND_NAME).toBe('Ghost Key')
  })

  it("shows Person 3's painted ghost, body under face, hidden from screen readers", () => {
    render(<Brand />)
    const mark = screen.getByTestId('brand-mark')
    expect(mark.getAttribute('aria-hidden')).toBe('true')
    const layers = [...mark.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? '')
    // Compare with the imported files, not file names: Vite turns small files such as
    // ghost-face.svg into a data: URL that does not contain the file name.
    expect(layers).toEqual([ghostBody, ghostFace])
  })

  it('draws no flat inline ghost', () => {
    const { container } = render(<Brand />)
    expect(container.querySelector('svg')).toBeNull()
  })
})
