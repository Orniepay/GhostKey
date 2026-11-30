import type { CSSProperties } from 'react'

export interface LiveRegionProps {
  message: string
}

// Hidden on screen, still in the accessibility tree. No colors.
const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  margin: '-1px',
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
}

export function LiveRegion({ message }: LiveRegionProps) {
  return (
    <div role="status" aria-live="polite" style={visuallyHidden}>
      {message}
    </div>
  )
}
