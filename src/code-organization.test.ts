import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

// Validates: Requirements 18.1, 18.3, 18.5, 18.6, 18.8, 18.12
// Code organization rules checked by scanning every file under src/.

const SRC = join(process.cwd(), 'src')

/** Files a tool requires to default-export. Listed explicitly. Paths are relative to the project root. */
export const DEFAULT_EXPORT_ALLOWED: readonly string[] = ['vite.config.ts', 'eslint.config.js']

/** The only non-component .tsx file that is not PascalCase: the Vite entry point. */
export const TSX_NON_COMPONENT_ALLOWED: readonly string[] = ['main.tsx']

/** Removes comments. String contents are kept (use stripStrings to blank them). */
export function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

/** Removes comments and empties string and template literals, so words inside text are not read as code. */
export function stripCommentsAndStrings(source: string): string {
  return stripComments(source)
    .replace(/([:=(,[]\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/g, '$1//')
    .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, (m) => m[0] + m[0])
}

export function listFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) listFiles(full, out)
    else out.push(full)
  }
  return out
}

function rel(file: string): string {
  return relative(process.cwd(), file).split(sep).join('/')
}

const ANY_PATTERNS: readonly RegExp[] = [
  /:\s*any\b/,
  /\bas\s+any\b/,
  /<\s*any\s*[>,[]/,
  /,\s*any\s*>/,
  /\bany\s*\[\]/,
  /\|\s*any\b/,
  /\bany\s*\|/,
]

export function findAnyType(source: string): boolean {
  const code = stripCommentsAndStrings(source)
  return ANY_PATTERNS.some((p) => p.test(code))
}

export function hasDefaultExport(source: string): boolean {
  return /\bexport\s+default\b/.test(stripCommentsAndStrings(source))
}

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/
const PASCAL = /^[A-Z][A-Za-z0-9]*$/

/** Returns a problem description, or null when the file name follows the naming rule. */
export function checkFileName(path: string): string | null {
  const name = path.split('/').pop() ?? path
  const m = /^(.*?)((?:\.[a-z0-9-]+)*)\.(tsx|ts)$/.exec(name)
  if (!m) return null
  const stem = m[1]
  const middle = m[2]
  const ext = m[3]
  const isTest = middle.split('.').includes('test')
  if (ext === 'ts') return KEBAB.test(stem) ? null : 'TypeScript file must be kebab-case'
  if (isTest) {
    return KEBAB.test(stem) || PASCAL.test(stem) ? null : 'test file must be PascalCase or kebab-case'
  }
  if (TSX_NON_COMPONENT_ALLOWED.includes(name)) return null
  return PASCAL.test(stem) && middle === '' ? null : 'component file must be PascalCase'
}

export function usesBrowserGlobalOrReact(source: string): string[] {
  const code = stripComments(source)
  const rules: ReadonlyArray<readonly [string, RegExp]> = [
    ['react import', /\bfrom\s+['"]react(?:-dom)?(?:\/[^'"]*)?['"]/],
    ['react require', /\brequire\(\s*['"]react/],
    ['window', /\bwindow\b/],
    ['document', /\bdocument\b/],
    ['navigator', /\bnavigator\b/],
    ['localStorage', /\blocalStorage\b/],
    ['matchMedia', /\bmatchMedia\b/],
  ]
  return rules.filter(([, p]) => p.test(code)).map(([n]) => n)
}

const KEY_PATTERNS: readonly RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b[A-Z0-9_]*(?:API_KEY|SECRET|TOKEN)\b\s*[:=]\s*['"][A-Za-z0-9_\-./+=]{16,}['"]/,
]

export function containsApiKey(source: string): boolean {
  return KEY_PATTERNS.some((p) => p.test(source))
}

const allFiles = listFiles(SRC)
const tsFiles = allFiles.filter((f) => /\.(ts|tsx)$/.test(f))
const SELF = 'src/code-organization.test.ts'
const read = (f: string): string => readFileSync(f, 'utf8')

describe('code organization scanners (self-checks)', () => {
  it('finds any in each common position', () => {
    for (const s of ['let a: any', 'x as any', 'Array<any>', 'Map<string, any>', 'a: any[]', 'a: string | any']) {
      expect(findAnyType(s), s).toBe(true)
    }
  })

  it('ignores any in comments and plain words', () => {
    expect(findAnyType('// a: any\nconst many = 1 /* x as any */')).toBe(false)
    expect(findAnyType('const company = anyone()')).toBe(false)
    expect(findAnyType('const p = { pattern: /<any>/ }')).toBe(false)
    expect(findAnyType("it('any run: any is fine', () => {})")).toBe(false)
  })

  it('finds default exports and ignores named ones', () => {
    expect(hasDefaultExport('export default function A() {}')).toBe(true)
    expect(hasDefaultExport('export function A() {}\n// export default x')).toBe(false)
  })

  it('accepts and rejects file names', () => {
    expect(checkFileName('src/components/MorseKey.tsx')).toBeNull()
    expect(checkFileName('src/components/MorseKey.test.tsx')).toBeNull()
    expect(checkFileName('src/hooks/use-frame-loop.test.tsx')).toBeNull()
    expect(checkFileName('src/main.tsx')).toBeNull()
    expect(checkFileName('src/core/morse/morse-decoder.ts')).toBeNull()
    expect(checkFileName('src/core/morse/MorseDecoder.ts')).not.toBeNull()
    expect(checkFileName('src/core/morse/morse_decoder.ts')).not.toBeNull()
    expect(checkFileName('src/components/morse-key.tsx')).not.toBeNull()
  })

  it('finds React and browser globals in core code', () => {
    expect(usesBrowserGlobalOrReact("import { useState } from 'react'")).toContain('react import')
    for (const g of ['window', 'document', 'navigator', 'localStorage', 'matchMedia']) {
      expect(usesBrowserGlobalOrReact(`const x = ${g}.foo`)).toContain(g)
    }
    expect(usesBrowserGlobalOrReact('// window\nconst x = 1')).toEqual([])
  })

  it('finds API key patterns and ignores ordinary text', () => {
    expect(containsApiKey('const k = "' + 'sk-' + 'a'.repeat(30) + '"')).toBe(true)
    expect(containsApiKey('AKIA' + 'A'.repeat(16))).toBe(true)
    expect(containsApiKey('OPENAI_API_KEY = "' + 'x'.repeat(24) + '"')).toBe(true)
    expect(containsApiKey('const task-list = "sk-short"')).toBe(false)
    expect(containsApiKey('process.env.OPENAI_API_KEY')).toBe(false)
  })

  it('lists the files under src', () => {
    expect(tsFiles.length).toBeGreaterThan(20)
    expect(tsFiles.map(rel)).toContain(SELF)
  })
})

describe('code organization of src/', () => {
  it('uses no any type (18.8)', () => {
    const bad = tsFiles.filter((f) => rel(f) !== SELF && findAnyType(read(f))).map(rel)
    expect(bad).toEqual([])
  })

  it('uses named exports only, except files a tool requires (18.6)', () => {
    const bad = tsFiles
      .filter((f) => !DEFAULT_EXPORT_ALLOWED.includes(rel(f)) && hasDefaultExport(read(f)))
      .map(rel)
    expect(bad).toEqual([])
  })

  it('names component files in PascalCase and other TypeScript files in kebab-case (18.5)', () => {
    const bad = tsFiles.map((f) => ({ file: rel(f), problem: checkFileName(rel(f)) })).filter((r) => r.problem)
    expect(bad).toEqual([])
  })

  it('keeps React and browser globals out of src/core/ (18.1)', () => {
    const core = tsFiles.filter((f) => rel(f).startsWith('src/core/') && !/\.test\.tsx?$/.test(f))
    expect(core.length).toBeGreaterThan(0)
    const bad = core
      .map((f) => ({ file: rel(f), found: usesBrowserGlobalOrReact(read(f)) }))
      .filter((r) => r.found.length > 0)
    expect(bad).toEqual([])
  })

  it('has no API key pattern in any file under src/ (18.12)', () => {
    const bad = allFiles
      .filter((f) => /\.(ts|tsx|css|svg|json|html|md)$/.test(f))
      .filter((f) => containsApiKey(read(f)))
      .map(rel)
    expect(bad).toEqual([])
  })
})
