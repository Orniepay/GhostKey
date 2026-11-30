// Test fakes for the main screen. None of them uses a real timer or network.

// ---------- Clock ----------

export interface FakeClock {
  now(): number
  advance(ms: number): void
  set(ms: number): void
}

export function createFakeClock(startMs = 0): FakeClock {
  let current = startMs
  return {
    now: () => current,
    advance: (ms: number) => {
      current += ms
    },
    set: (ms: number) => {
      current = ms
    },
  }
}

// ---------- Speech synthesis ----------

export interface FakeUtterance {
  text: string
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
}

export interface FakeSpeechSynthesis {
  speak(utterance: FakeUtterance): void
  cancel(): void
  /** Every utterance passed to speak, in order. */
  readonly spoken: readonly FakeUtterance[]
  /** Number of cancel calls. */
  readonly cancelCount: number
  /** Ordered log of calls, e.g. ['cancel', 'speak']. */
  readonly calls: readonly ('speak' | 'cancel')[]
  /** Fire onend on an utterance (default: the latest). */
  fireEnd(index?: number): void
  /** Fire onerror with the given error name on an utterance (default: the latest). */
  fireError(error: string, index?: number): void
}

export function createFakeSpeechSynthesis(): FakeSpeechSynthesis {
  const spoken: FakeUtterance[] = []
  const calls: ('speak' | 'cancel')[] = []
  let cancelCount = 0

  function pick(index: number | undefined): FakeUtterance | undefined {
    return spoken[index ?? spoken.length - 1]
  }

  return {
    speak(utterance) {
      calls.push('speak')
      spoken.push(utterance)
    },
    cancel() {
      calls.push('cancel')
      cancelCount += 1
    },
    spoken,
    get cancelCount() {
      return cancelCount
    },
    calls,
    fireEnd(index) {
      pick(index)?.onend?.()
    },
    fireError(error, index) {
      pick(index)?.onerror?.({ error })
    },
  }
}

// ---------- Audio context ----------

export interface FakeToneStart {
  /** Fake clock reading when start() was called. */
  readonly atMs: number
  /** The `when` argument given to start(), in seconds (0 if none). */
  readonly whenSeconds: number
}

export interface FakeOscillator {
  frequency: { value: number }
  connect(destination: unknown): void
  start(whenSeconds?: number): void
  stop(whenSeconds?: number): void
}

export interface FakeAudioContext {
  readonly currentTime: number
  readonly destination: object
  createOscillator(): FakeOscillator
  /** Every recorded tone start, in order. */
  readonly toneStarts: readonly FakeToneStart[]
  /** Every recorded tone stop (fake clock reading), in order. */
  readonly toneStops: readonly number[]
}

export function createFakeAudioContext(clock: FakeClock): FakeAudioContext {
  const toneStarts: FakeToneStart[] = []
  const toneStops: number[] = []
  const destination = {}

  return {
    get currentTime() {
      return clock.now() / 1000
    },
    destination,
    createOscillator() {
      return {
        frequency: { value: 440 },
        connect: () => undefined,
        start: (whenSeconds = 0) => {
          toneStarts.push({ atMs: clock.now(), whenSeconds })
        },
        stop: () => {
          toneStops.push(clock.now())
        },
      }
    },
    toneStarts,
    toneStops,
  }
}

// ---------- matchMedia ----------

export interface FakeMediaQueryList {
  readonly matches: boolean
  readonly media: string
  addEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void
  removeEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void
}

export interface FakeMatchMedia {
  /** Use this as `window.matchMedia`. */
  readonly matchMedia: (query: string) => FakeMediaQueryList
  /** Change `matches` and send a change event to every listener. */
  setMatches(matches: boolean): void
  readonly listenerCount: number
  /** Queries asked for, in order. */
  readonly queries: readonly string[]
}

export function createFakeMatchMedia(initialMatches = false): FakeMatchMedia {
  let matches = initialMatches
  const listeners = new Set<(event: { matches: boolean }) => void>()
  const queries: string[] = []

  return {
    matchMedia(query) {
      queries.push(query)
      return {
        get matches() {
          return matches
        },
        media: query,
        addEventListener: (_type, listener) => {
          listeners.add(listener)
        },
        removeEventListener: (_type, listener) => {
          listeners.delete(listener)
        },
      }
    },
    setMatches(next) {
      matches = next
      for (const listener of [...listeners]) listener({ matches })
    },
    get listenerCount() {
      return listeners.size
    },
    queries,
  }
}

// ---------- Storage ----------

export interface FakeStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  /** Copy of everything stored. */
  snapshot(): Record<string, string>
}

export function createFakeStorage(initial: Record<string, string> = {}): FakeStorage {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    snapshot: () => Object.fromEntries(map),
  }
}

export interface ThrowingStorageOptions {
  readonly failRead?: boolean
  readonly failWrite?: boolean
}

/** Storage that throws on read, write, or both. Reads and writes that do not fail use an in-memory map. */
export function createThrowingStorage(options: ThrowingStorageOptions = {}): FakeStorage {
  const inner = createFakeStorage()
  const failRead = options.failRead ?? true
  const failWrite = options.failWrite ?? true
  return {
    getItem(key) {
      if (failRead) throw new Error('fake storage: read failed')
      return inner.getItem(key)
    },
    setItem(key, value) {
      if (failWrite) throw new Error('fake storage: write failed')
      inner.setItem(key, value)
    },
    snapshot: () => inner.snapshot(),
  }
}
