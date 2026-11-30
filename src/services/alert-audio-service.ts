// Plays the repeating Alert_Tone with WebAudio. Wraps a minimal audio context type
// so tests can use a fake with no audio hardware.

export interface OscillatorLike {
  frequency: { value: number }
  connect(destination: unknown): void
  start(whenSeconds?: number): void
  stop(whenSeconds?: number): void
}

export interface AudioContextLike {
  readonly currentTime: number
  readonly destination: unknown
  createOscillator(): OscillatorLike
  resume?(): unknown
}

export interface AlertAudioService {
  /** Start the repeating tone. The first tone plays at once. Does nothing if already started. */
  start(): void
  /** Stop the tone and any further repeats. */
  stop(): void
  /** False when there is no audio context. */
  isAvailable(): boolean
}

export interface AlertAudioScheduler {
  setTimeout(callback: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

/** One tone start every 600 ms is at most 2 starts per second. */
export const ALERT_TONE_REPEAT_MS = 600
const ALERT_TONE_LENGTH_MS = 250
const ALERT_TONE_FREQUENCY_HZ = 880

const defaultScheduler: AlertAudioScheduler = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export function createAlertAudioService(
  context: AudioContextLike | undefined,
  scheduler: AlertAudioScheduler = defaultScheduler,
): AlertAudioService {
  let running = false
  let timer: unknown = undefined
  let endTimer: unknown = undefined
  let current: OscillatorLike | undefined = undefined

  function stopCurrent(): void {
    if (endTimer !== undefined) {
      scheduler.clearTimeout(endTimer)
      endTimer = undefined
    }
    const oscillator = current
    current = undefined
    if (oscillator === undefined) return
    try {
      oscillator.stop()
    } catch {
      // Already stopped. Nothing to do.
    }
  }

  function playTone(audio: AudioContextLike): void {
    try {
      const oscillator = audio.createOscillator()
      oscillator.frequency.value = ALERT_TONE_FREQUENCY_HZ
      oscillator.connect(audio.destination)
      oscillator.start()
      current = oscillator
      endTimer = scheduler.setTimeout(stopCurrent, ALERT_TONE_LENGTH_MS)
    } catch {
      // Audio failed. The alert still shows; keep trying on the next repeat.
    }
  }

  function tick(audio: AudioContextLike): void {
    if (!running) return
    playTone(audio)
    timer = scheduler.setTimeout(() => tick(audio), ALERT_TONE_REPEAT_MS)
  }

  return {
    start() {
      if (context === undefined || running) return
      running = true
      try {
        void context.resume?.()
      } catch {
        // Ignore. The tone may stay silent.
      }
      tick(context)
    },
    stop() {
      running = false
      if (timer !== undefined) {
        scheduler.clearTimeout(timer)
        timer = undefined
      }
      stopCurrent()
    },
    isAvailable() {
      return context !== undefined
    },
  }
}
