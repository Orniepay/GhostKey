import { useCallback, useEffect, useRef, useState } from 'react'

/** Time each message stays in the live region before the next one replaces it. */
export const ANNOUNCE_GAP_MS = 100

/** Invisible mark added to every other message so repeated text still changes the DOM. */
const REPEAT_MARK = '\u200B'

export interface LiveAnnouncer {
  /** Current text for the live region. */
  message: string
  /** Adds a message to the end of the queue. Nothing is ever dropped. */
  announce: (text: string) => void
}

export function useLiveAnnouncer(): LiveAnnouncer {
  const [message, setMessage] = useState('')
  const queueRef = useRef<string[]>([])
  const busyRef = useRef(false)
  const flipRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const showNextRef = useRef<() => void>(() => undefined)

  const showNext = useCallback((): void => {
    const next = queueRef.current.shift()
    if (next === undefined) {
      busyRef.current = false
      timerRef.current = null
      return
    }
    busyRef.current = true
    flipRef.current = !flipRef.current
    setMessage(flipRef.current ? next : next + REPEAT_MARK)
    timerRef.current = setTimeout(() => showNextRef.current(), ANNOUNCE_GAP_MS)
  }, [])

  useEffect(() => {
    showNextRef.current = showNext
  }, [showNext])

  const announce = useCallback(
    (text: string): void => {
      queueRef.current.push(text)
      if (!busyRef.current) showNext()
    },
    [showNext],
  )

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current)
    },
    [],
  )

  return { message, announce }
}
