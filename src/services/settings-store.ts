import type { SwitchMode } from '../core/morse'

export interface SavedSettings {
  readonly calmMode: boolean
  readonly switchMode: SwitchMode
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const SETTINGS_STORAGE_KEY = 'ghost-key:settings'

export const DEFAULT_SETTINGS: SavedSettings = {
  calmMode: false,
  switchMode: 'one-switch',
}

const SWITCH_MODES: readonly SwitchMode[] = ['one-switch', 'two-switch', 'three-switch']

function isSwitchMode(value: unknown): value is SwitchMode {
  return typeof value === 'string' && (SWITCH_MODES as readonly string[]).includes(value)
}

/** Reads saved settings. Never throws. Each broken or missing field falls back to its default. */
export function readSettings(storage: StorageLike | null | undefined): SavedSettings {
  let raw: string | null
  try {
    raw = storage ? storage.getItem(SETTINGS_STORAGE_KEY) : null
  } catch {
    return DEFAULT_SETTINGS
  }
  if (typeof raw !== 'string') return DEFAULT_SETTINGS

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return DEFAULT_SETTINGS
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return DEFAULT_SETTINGS
  }
  const record = parsed as Record<string, unknown>
  return {
    calmMode: typeof record.calmMode === 'boolean' ? record.calmMode : DEFAULT_SETTINGS.calmMode,
    switchMode: isSwitchMode(record.switchMode) ? record.switchMode : DEFAULT_SETTINGS.switchMode,
  }
}

/** Saves only the settings JSON. Returns false when saving fails. */
export function writeSettings(
  storage: StorageLike | null | undefined,
  settings: SavedSettings,
): boolean {
  if (!storage) return false
  try {
    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ calmMode: settings.calmMode, switchMode: settings.switchMode }),
    )
    return true
  } catch {
    return false
  }
}
