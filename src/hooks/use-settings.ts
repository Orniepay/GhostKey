import { useCallback, useRef, useState } from 'react'
import type { SwitchMode } from '../core/morse'
import {
  readSettings,
  writeSettings,
  type SavedSettings,
  type StorageLike,
} from '../services/settings-store'

export interface UseSettingsResult {
  readonly calmMode: boolean
  readonly switchMode: SwitchMode
  readonly setCalmMode: (calmMode: boolean) => void
  readonly setSwitchMode: (switchMode: SwitchMode) => void
  readonly saveFailed: boolean
  readonly dismissSaveFailed: () => void
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/**
 * Settings saved in the browser. Read once before the first render.
 * A failed save keeps the new value for the session and sets `saveFailed`.
 * `storage` can be injected for tests; it defaults to `window.localStorage`.
 */
export function useSettings(storage?: StorageLike | null): UseSettingsResult {
  const [initial] = useState<{ storage: StorageLike | null; settings: SavedSettings }>(() => {
    const resolved = storage === undefined ? defaultStorage() : storage
    return { storage: resolved, settings: readSettings(resolved) }
  })
  const [settings, setSettings] = useState<SavedSettings>(initial.settings)
  const [saveFailed, setSaveFailed] = useState(false)
  const latest = useRef<SavedSettings>(initial.settings)

  const apply = useCallback(
    (next: SavedSettings) => {
      latest.current = next
      const saved = writeSettings(initial.storage, next)
      setSettings(next)
      setSaveFailed(!saved)
    },
    [initial.storage],
  )

  const setCalmMode = useCallback(
    (calmMode: boolean) => apply({ ...latest.current, calmMode }),
    [apply],
  )
  const setSwitchMode = useCallback(
    (switchMode: SwitchMode) => apply({ ...latest.current, switchMode }),
    [apply],
  )
  const dismissSaveFailed = useCallback(() => setSaveFailed(false), [])

  return {
    calmMode: settings.calmMode,
    switchMode: settings.switchMode,
    setCalmMode,
    setSwitchMode,
    saveFailed,
    dismissSaveFailed,
  }
}
