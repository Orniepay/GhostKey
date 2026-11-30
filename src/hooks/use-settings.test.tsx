import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SETTINGS_STORAGE_KEY, type StorageLike } from '../services/settings-store'
import { createFakeStorage } from '../test-support/fakes'
import { useSettings } from './use-settings'

function storedSettings(storage: { snapshot(): Record<string, string> }): unknown {
  const raw = storage.snapshot()[SETTINGS_STORAGE_KEY]
  return raw === undefined ? undefined : JSON.parse(raw)
}

/** Storage whose writes fail while `failing` is true. */
function createSwitchableStorage(): StorageLike & { failing: boolean } {
  const inner = createFakeStorage()
  const storage = {
    failing: false,
    getItem: (key: string) => inner.getItem(key),
    setItem(key: string, value: string) {
      if (storage.failing) throw new Error('write failed')
      inner.setItem(key, value)
    },
  }
  return storage
}

describe('useSettings', () => {
  it('applies saved values on the first render', () => {
    const storage = createFakeStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({ calmMode: true, switchMode: 'three-switch' }),
    })
    const { result } = renderHook(() => useSettings(storage))
    expect(result.current.calmMode).toBe(true)
    expect(result.current.switchMode).toBe('three-switch')
    expect(result.current.saveFailed).toBe(false)
  })

  it('uses defaults when nothing is stored', () => {
    const { result } = renderHook(() => useSettings(createFakeStorage()))
    expect(result.current.calmMode).toBe(false)
    expect(result.current.switchMode).toBe('one-switch')
  })

  it('reads storage once, before the first render', () => {
    let reads = 0
    const storage: StorageLike = {
      getItem: () => {
        reads += 1
        return null
      },
      setItem: () => {},
    }
    const { result, rerender } = renderHook(() => useSettings(storage))
    act(() => result.current.setCalmMode(true))
    rerender()
    expect(reads).toBe(1)
  })

  it('writes the complete settings on every change', () => {
    const storage = createFakeStorage()
    const { result } = renderHook(() => useSettings(storage))
    act(() => result.current.setCalmMode(true))
    expect(storedSettings(storage)).toEqual({ calmMode: true, switchMode: 'one-switch' })
    act(() => result.current.setSwitchMode('two-switch'))
    expect(storedSettings(storage)).toEqual({ calmMode: true, switchMode: 'two-switch' })
    expect(result.current.calmMode).toBe(true)
    expect(result.current.switchMode).toBe('two-switch')
  })

  it('keeps both values when two changes happen in one update', () => {
    const storage = createFakeStorage()
    const { result } = renderHook(() => useSettings(storage))
    act(() => {
      result.current.setCalmMode(true)
      result.current.setSwitchMode('three-switch')
    })
    expect(storedSettings(storage)).toEqual({ calmMode: true, switchMode: 'three-switch' })
  })

  it('keeps the new value and sets saveFailed when saving fails', () => {
    const storage = createSwitchableStorage()
    storage.failing = true
    const { result } = renderHook(() => useSettings(storage))
    act(() => result.current.setCalmMode(true))
    expect(result.current.calmMode).toBe(true)
    expect(result.current.saveFailed).toBe(true)
  })

  it('clears saveFailed after a later successful save', () => {
    const storage = createSwitchableStorage()
    storage.failing = true
    const { result } = renderHook(() => useSettings(storage))
    act(() => result.current.setCalmMode(true))
    expect(result.current.saveFailed).toBe(true)
    storage.failing = false
    act(() => result.current.setSwitchMode('two-switch'))
    expect(result.current.saveFailed).toBe(false)
    expect(result.current.calmMode).toBe(true)
  })

  it('clears saveFailed on dismiss and keeps the values', () => {
    const storage = createSwitchableStorage()
    storage.failing = true
    const { result } = renderHook(() => useSettings(storage))
    act(() => result.current.setCalmMode(true))
    act(() => result.current.dismissSaveFailed())
    expect(result.current.saveFailed).toBe(false)
    expect(result.current.calmMode).toBe(true)
  })

  it('works with no storage at all', () => {
    const { result } = renderHook(() => useSettings(null))
    act(() => result.current.setCalmMode(true))
    expect(result.current.calmMode).toBe(true)
    expect(result.current.saveFailed).toBe(true)
  })
})
