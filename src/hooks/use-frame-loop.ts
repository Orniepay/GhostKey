import { useEffect, useRef } from 'react'

export function shouldRequestFrame(
  pendingPattern: string,
  heldCount: number,
): boolean {
  return pendingPattern !== '' || heldCount > 0
}

export function useFrameLoop(
  active: boolean,
  onFrame: (atMs: number) => void,
  clock: { now: () => number },
): void {
  const onFrameRef = useRef(onFrame)
  const clockRef = useRef(clock)

  useEffect(() => {
    onFrameRef.current = onFrame
    clockRef.current = clock
  })

  useEffect(() => {
    if (!active) return undefined

    let handle: number | null = null
    const tick = (): void => {
      handle = null
      onFrameRef.current(clockRef.current.now())
      handle = requestAnimationFrame(tick)
    }
    handle = requestAnimationFrame(tick)

    return () => {
      if (handle !== null) cancelAnimationFrame(handle)
      handle = null
    }
  }, [active])
}
