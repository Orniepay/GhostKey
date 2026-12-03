import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Static check of the hold animation styles (HoldIcon, ProgressRing, PressButton).
 * Requirements 6.5, 6.8, 7.1, 7.2, 16.16, 19.8.
 */

const CSS_FILES = ['HoldIcon.css', 'PressButton.css'] as const
const TSX_FILES = ['HoldIcon.tsx', 'ProgressRing.tsx', 'PressButton.tsx'] as const
const ALLOWED_PROPERTIES = new Set(['transform', 'opacity', 'none'])

function read(name: string): string {
  return readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Splits on commas that are not inside parentheses. */
function splitTopLevel(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const ch of value) {
    if (ch === '(') depth += 1
    if (ch === ')') depth -= 1
    if (ch === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  if (current.trim() !== '') parts.push(current.trim())
  return parts
}

/** Returns the body of every block that starts with the given at-rule header. */
function atRuleBlocks(css: string, headerPattern: RegExp): string[] {
  const blocks: string[] = []
  const re = new RegExp(headerPattern.source, 'g')
  let match: RegExpExecArray | null
  while ((match = re.exec(css)) !== null) {
    let i = css.indexOf('{', match.index + match[0].length - 1)
    if (i < 0) continue
    const start = i + 1
    let depth = 1
    i += 1
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1
      if (css[i] === '}') depth -= 1
      i += 1
    }
    blocks.push(css.slice(start, i - 1))
  }
  return blocks
}

interface Declaration {
  readonly property: string
  readonly value: string
}

function declarations(css: string, propertyPattern: RegExp): Declaration[] {
  const found: Declaration[] = []
  const re = new RegExp(`(?:^|[;{\\s])(${propertyPattern.source})\\s*:\\s*([^;}]+)`, 'g')
  let match: RegExpExecArray | null
  while ((match = re.exec(css)) !== null) {
    found.push({ property: match[1], value: match[2].trim() })
  }
  return found
}

/** Property names listed by one transition value, like "transform 0ms, opacity 250ms". */
function transitionedProperties(value: string): string[] {
  return splitTopLevel(value).map((part) => part.split(/\s+/)[0])
}

/** Transition declarations in inline style strings of a component, like transition: 'none'. */
function inlineTransitions(source: string): string[] {
  const values: string[] = []
  const re = /transition\s*:\s*(['"`])([^'"`]*)\1/g
  let match: RegExpExecArray | null
  while ((match = re.exec(source)) !== null) values.push(match[2])
  return values
}

function isZeroOrNone(value: string): boolean {
  const v = value.trim()
  return v === 'none' || /^0(\.0+)?m?s$/.test(v)
}

const cssSources = CSS_FILES.map((name) => ({ name, css: stripComments(read(name)) }))
const tsxSources = TSX_FILES.map((name) => ({ name, source: stripComments(read(name)) }))

describe('hold animation CSS', () => {
  it('finds the style files and some transitions to check', () => {
    const all = cssSources.flatMap(({ css }) => declarations(css, /transition/))
    expect(all.length).toBeGreaterThan(0)
  })

  it('transition lists only transform and opacity', () => {
    for (const { name, css } of cssSources) {
      for (const d of declarations(css, /transition(?:-property)?/)) {
        for (const property of transitionedProperties(d.value)) {
          expect(ALLOWED_PROPERTIES.has(property), `${name}: "${d.value}" uses ${property}`).toBe(true)
        }
      }
    }
  })

  it('inline transition strings in components list only transform and opacity', () => {
    for (const { name, source } of tsxSources) {
      for (const value of inlineTransitions(source)) {
        for (const property of transitionedProperties(value)) {
          expect(ALLOWED_PROPERTIES.has(property), `${name}: "${value}" uses ${property}`).toBe(true)
        }
      }
    }
  })

  it('animation and keyframes use only transform and opacity', () => {
    for (const { name, css } of cssSources) {
      for (const block of atRuleBlocks(css, /@keyframes\s+[\w-]+\s*\{/)) {
        const props = [...block.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1])
        for (const p of props) {
          expect(ALLOWED_PROPERTIES.has(p), `${name}: keyframes animate ${p}`).toBe(true)
        }
      }
      for (const d of declarations(css, /animation(?:-name)?/)) {
        expect(isZeroOrNone(d.value) || /^[\w-]+/.test(d.value), `${name}: ${d.value}`).toBe(true)
      }
    }
  })

  it('never transitions stroke-dashoffset on the Progress_Ring', () => {
    for (const { name, css } of cssSources) {
      for (const d of declarations(css, /transition(?:-property)?/)) {
        expect(d.value, `${name}`).not.toMatch(/stroke-dashoffset/)
      }
    }
    const ring = tsxSources.find((s) => s.name === 'ProgressRing.tsx')
    expect(ring).toBeDefined()
    const values = inlineTransitions(ring?.source ?? '')
    expect(values.length).toBeGreaterThan(0)
    for (const value of values) {
      expect(value).toBe('none')
      expect(value).not.toMatch(/stroke-dashoffset/)
    }
  })

  it('has no animated filter', () => {
    for (const { name, css } of cssSources) {
      for (const d of declarations(css, /transition(?:-property)?/)) {
        expect(d.value, name).not.toMatch(/filter/)
      }
      for (const block of atRuleBlocks(css, /@keyframes\s+[\w-]+\s*\{/)) {
        expect(block, name).not.toMatch(/filter/)
      }
    }
    for (const { name, source } of tsxSources) {
      for (const value of inlineTransitions(source)) expect(value, name).not.toMatch(/filter/)
    }
  })

  it('has no animation or transition duration above 0 ms under prefers-reduced-motion', () => {
    for (const { name, css } of cssSources) {
      const blocks = atRuleBlocks(css, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/)
      for (const block of blocks) {
        const motion = declarations(block, /(?:transition|animation)(?:-duration|-property|-name)?/)
        for (const d of motion) {
          expect(isZeroOrNone(d.value), `${name}: ${d.property}: ${d.value}`).toBe(true)
        }
      }
    }
    const hold = cssSources.find((s) => s.name === 'HoldIcon.css')
    const reduced = atRuleBlocks(
      hold?.css ?? '',
      /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/,
    )
    expect(reduced.length).toBe(1)
    for (const selector of ['.hold-icon__layer', '.hold-icon__lit', '.hold-icon__angel']) {
      expect(reduced[0]).toContain(selector)
    }
  })

  it('shows the Angel_Piece at once, swaps its frames at once, and fades it out over the hold fade time', () => {
    const hold = cssSources.find((s) => s.name === 'HoldIcon.css')?.css ?? ''
    const body = (header: RegExp): string[] => atRuleBlocks(hold, header).map((b) => b.trim())
    expect(body(/\n\.hold-icon__angel\s*\{/)).toEqual(['transition: opacity var(--hold-fade-ms, 250ms);'])
    expect(body(/\n\.hold-icon__angel--shown\s*\{/)).toEqual(['transition: none;'])
    expect(body(/\n\.hold-icon__frame\s*\{/)).toEqual(['transition: none;'])
  })

  it('sets every hold fade duration to 0 ms in Calm mode and with reduced motion', () => {
    const source = tsxSources.find((s) => s.name === 'HoldIcon.tsx')?.source ?? ''
    expect(source).toMatch(/const motionOff = reducedMotion \|\| calmMode/)
    expect(source).toMatch(/const fadeMs = motionOff \? 0 :/)
    expect(source).toMatch(/const litFadeMs = motionOff \? 0 :/)
    expect(source).toMatch(/'--hold-fade-ms':\s*`\$\{fadeMs\}ms`/)
    expect(source).toMatch(/'--hold-lit-fade-ms':\s*`\$\{litFadeMs\}ms`/)
  })

  it('does not add Calm mode rules that set a nonzero duration', () => {
    for (const { name, css } of cssSources) {
      for (const block of atRuleBlocks(css, /[^{}]*data-theme\s*=\s*["']?calm["']?[^{}]*\{/)) {
        for (const d of declarations(block, /(?:transition|animation)(?:-duration)?/)) {
          expect(isZeroOrNone(d.value), `${name}: ${d.value}`).toBe(true)
        }
      }
    }
  })
})

describe('hold animation CSS scanner self-checks', () => {
  it('flags a transition on a disallowed property', () => {
    const css = '.a { transition: stroke-dashoffset 200ms, opacity 100ms; }'
    const props = declarations(css, /transition/).flatMap((d) => transitionedProperties(d.value))
    expect(props).toContain('stroke-dashoffset')
  })

  it('does not split commas inside var()', () => {
    expect(transitionedProperties('opacity var(--x, 250ms), transform 0ms')).toEqual([
      'opacity',
      'transform',
    ])
  })

  it('ignores commented-out declarations', () => {
    const css = stripComments('/* transition: filter 1s; */ .a { transition: none; }')
    expect(declarations(css, /transition/).map((d) => d.value)).toEqual(['none'])
  })

  it('reads the body of a reduced-motion media block', () => {
    const css = '@media (prefers-reduced-motion: reduce) { .a { transition: none; } } .b { x: 1 }'
    const blocks = atRuleBlocks(css, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toContain('transition: none')
    expect(blocks[0]).not.toContain('.b')
  })
})
