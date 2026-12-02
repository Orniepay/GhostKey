import type { CSSProperties } from 'react'
import ghostBody from '../assets/icons/ghost-body.png'
import ghostFace from '../assets/icons/ghost-face.svg'
import './Brand.css'

export const BRAND_NAME = 'Ghost Key'

/**
 * Person 3's painted ghost in a small badge, as on the dev branch: the body PNG with the face SVG on top.
 * Both files share one canvas, so the two layers line up exactly.
 */
function BrandMark() {
  return (
    <span className="brand__mark" aria-hidden="true" data-testid="brand-mark">
      <img className="brand__mark-layer" src={ghostBody} alt="" />
      <img className="brand__mark-layer" src={ghostFace} alt="" />
    </span>
  )
}

/** The app name. It is one heading; the letters rise in one by one on load. */
export function Brand() {
  return (
    <div className="brand">
      <BrandMark />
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
