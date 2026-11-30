import type { CSSProperties } from 'react'
import './Brand.css'

export const BRAND_NAME = 'Ghost Key'

/** Tiny inline ghost, drawn with currentColor-free CSS classes so colors stay in tokens.css. */
function GhostIcon() {
  return (
    <svg className="brand__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        className="brand__ghost-body"
        d="M12 2.5c-4.1 0-7 3-7 7.2V20c0 .8.9 1.2 1.5.7l1.6-1.4 1.7 1.6c.4.4 1 .4 1.4 0L12 19.3l1.8 1.6c.4.4 1 .4 1.4 0l1.7-1.6 1.6 1.4c.6.5 1.5.1 1.5-.7V9.7c0-4.2-2.9-7.2-7-7.2z"
      />
      <circle className="brand__ghost-eye" cx="9.3" cy="10.2" r="1.3" />
      <circle className="brand__ghost-eye" cx="14.7" cy="10.2" r="1.3" />
    </svg>
  )
}

/** The app name. It is one heading; the letters rise in one by one on load. */
export function Brand() {
  return (
    <div className="brand">
      <GhostIcon />
      <h1
        className="app__title brand__title"
        aria-label={BRAND_NAME}
        style={{ '--letter-count': BRAND_NAME.length } as CSSProperties}
      >
        {[...BRAND_NAME].map((letter, index) => (
          <span
            key={index}
            className="brand__letter"
            aria-hidden="true"
            style={{ '--letter-i': index } as CSSProperties}
          >
            {letter === ' ' ? '\u00A0' : letter}
          </span>
        ))}
      </h1>
    </div>
  )
}
