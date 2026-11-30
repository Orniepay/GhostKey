import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createFakeStorage, createThrowingStorage } from '../test-support/fakes'
import { corruptedSettingsText, savedSettings } from '../test-support/main-screen-arbitraries'
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  readSettings,
  writeSettings,
} from './settings-store'

function stored(value: string) {
  return createFakeStorage({ [SETTINGS_STORAGE_KEY]: value })
}

describe('settings-store', () => {
  it('has the expected defaults', () => {
    expect(DEFAULT_SETTINGS).toEqual({ calmMode: false, switchMode: 'one-switch' })
  })

  it('returns defaults when nothing is stored', () => {
    expect(readSettings(createFakeStorage())).toEqual(DEFAULT_SETTINGS)
  })

  it('reads back saved values', () => {
    const storage = createFakeStorage()
    expect(writeSettings(storage, { calmMode: true, switchMode: 'three-switch' })).toBe(true)
    expect(readSettings(storage)).toEqual({ calmMode: true, switchMode: 'three-switch' })
  })

  it('returns defaults for invalid JSON', () => {
    expect(readSettings(stored('{not json'))).toEqual(DEFAULT_SETTINGS)
    expect(readSettings(stored(''))).toEqual(DEFAULT_SETTINGS)
  })

  it('returns defaults when the JSON is not an object', () => {
    for (const text of ['null', '5', '"x"', '[1,2]', 'true']) {
      expect(readSettings(stored(text))).toEqual(DEFAULT_SETTINGS)
    }
  })

  it('keeps the valid field when the other is the wrong type', () => {
    expect(readSettings(stored('{"calmMode":"yes","switchMode":"two-switch"}'))).toEqual({
      calmMode: false,
      switchMode: 'two-switch',
    })
    expect(readSettings(stored('{"calmMode":true,"switchMode":7}'))).toEqual({
      calmMode: true,
      switchMode: 'one-switch',
    })
  })

  it('defaults an unknown switch mode and keeps calm mode', () => {
    expect(readSettings(stored('{"calmMode":true,"switchMode":"four-switch"}'))).toEqual({
      calmMode: true,
      switchMode: 'one-switch',
    })
  })

  it('defaults missing fields', () => {
    expect(readSettings(stored('{"calmMode":true}'))).toEqual({
      calmMode: true,
      switchMode: 'one-switch',
    })
  })

  it('does not throw with missing or throwing storage', () => {
    expect(readSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(readSettings(createThrowingStorage({ failRead: true }))).toEqual(DEFAULT_SETTINGS)
  })

  it('returns false when setItem throws or storage is missing', () => {
    expect(writeSettings(createThrowingStorage({ failWrite: true }), DEFAULT_SETTINGS)).toBe(false)
    expect(writeSettings(undefined, DEFAULT_SETTINGS)).toBe(false)
  })

  it('writes only the settings JSON under one key', () => {
    const storage = createFakeStorage()
    writeSettings(storage, { calmMode: true, switchMode: 'two-switch' })
    const snapshot = storage.snapshot()
    expect(Object.keys(snapshot)).toEqual([SETTINGS_STORAGE_KEY])
    expect(JSON.parse(snapshot[SETTINGS_STORAGE_KEY])).toEqual({
      calmMode: true,
      switchMode: 'two-switch',
    })
  })
})

describe('settings-store properties', () => {
  // Feature: main-screen, Property 23: The settings round trip through storage, and corrupted or arbitrary stored values always yield a valid, defaulted result
  // Validates: Requirements 15.7, 15.8, 15.9, 15.10
  const isValid = (s: ReturnType<typeof readSettings>) =>
    typeof s.calmMode === 'boolean' &&
    ['one-switch', 'two-switch', 'three-switch'].includes(s.switchMode)

  it('round trips any valid settings', () => {
    fc.assert(
      fc.property(savedSettings, (settings) => {
        const storage = createFakeStorage()
        expect(writeSettings(storage, settings)).toBe(true)
        expect(readSettings(storage)).toEqual(settings)
      }),
      { numRuns: 100 },
    )
  })

  it('keeps valid fields and defaults the rest of partly valid objects', () => {
    const maybe = (valid: fc.Arbitrary<unknown>) =>
      fc.oneof(valid, fc.jsonValue(), fc.constant(undefined))
    fc.assert(
      fc.property(
        maybe(fc.boolean()),
        maybe(fc.constantFrom('one-switch', 'two-switch', 'three-switch')),
        (calmMode, switchMode) => {
          const text = JSON.stringify({ calmMode, switchMode })
          const result = readSettings(stored(text))
          const calmOk = typeof calmMode === 'boolean'
          const modeOk =
            typeof switchMode === 'string' &&
            ['one-switch', 'two-switch', 'three-switch'].includes(switchMode)
          expect(result.calmMode).toBe(calmOk ? calmMode : DEFAULT_SETTINGS.calmMode)
          expect(result.switchMode).toBe(modeOk ? switchMode : DEFAULT_SETTINGS.switchMode)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('never throws and always returns valid settings for arbitrary text', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          corruptedSettingsText,
          fc.string({ maxLength: 300 }),
          fc.string({ minLength: 10001, maxLength: 12000 }),
        ),
        (text) => {
          expect(isValid(readSettings(stored(text)))).toBe(true)
        },
      ),
      { numRuns: 100 },
    )
  })
})