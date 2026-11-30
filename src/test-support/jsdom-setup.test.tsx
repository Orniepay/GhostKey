import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

describe('jsdom test environment', () => {
  it('provides a document and renders React elements', () => {
    render(<p>hello ghost</p>)
    expect(typeof document).toBe('object')
    expect(screen.getByText('hello ghost')).toBeTruthy()
  })

  it('cleans up between tests', () => {
    expect(screen.queryByText('hello ghost')).toBeNull()
  })
})
