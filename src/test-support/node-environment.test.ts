import { describe, expect, it } from 'vitest'

describe('node test environment', () => {
  it('has no document in .test.ts files', () => {
    expect(typeof document).toBe('undefined')
  })
})
