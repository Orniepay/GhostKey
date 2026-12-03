// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from './App'
import { createFakeClock, createFakeMatchMedia, createFakeStorage } from './test-support/fakes'

// Validates: Requirements 17.1, 17.2, 17.3, 17.4, 17.5, 19.10
// The Vite starter content is gone and nothing refers to it.

const ROOT = process.cwd()
const SRC = join(ROOT, 'src')

const DELETED_ASSETS = ['src/assets/hero.png', 'src/assets/react.svg', 'src/assets/vite.svg']
const STARTER_TEXTS = [
  'Get started',
  'Edit src/App.tsx and save to test HMR',
  'count is',
  'Click on the Vite and React logos to learn more',
]
const KEPT_ASSETS = [
  'src/assets/icons/calm-dash.svg',
  'src/assets/icons/calm-dot.svg',
  'src/assets/icons/ghost-body.png',
  'src/assets/icons/ghost-face.svg',
  'src/assets/icons/halo-bottom.svg',
  'src/assets/icons/halo-default.svg',
  'src/assets/icons/halo-middle.svg',
  'src/assets/icons/halo-top.svg',
  'src/assets/icons/pumpkin-body.png',
  'src/assets/icons/pumpkin-face-lit.svg',
  'src/assets/icons/pumpkin-halo-wings-top.svg',
  'src/assets/icons/wing-bottom.svg',
  'src/assets/icons/wing-middle.svg',
  'src/assets/icons/wing-top.svg',
  'src/assets/scenes/halloween-background.png',
]

function read(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
}

function sourceFiles(dir: string): string[] {
  const found: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) found.push(...sourceFiles(full))
    else if (/\.(ts|tsx|css|html|svg)$/.test(name)) found.push(full)
  }
  return found
}

afterEach(() => {
  cleanup()
})

describe('starter content removal', () => {
  it('deletes the three starter asset files', () => {
    for (const path of DELETED_ASSETS) expect(existsSync(join(ROOT, path)), path).toBe(false)
  })

  it('keeps every icon and scene file', () => {
    for (const path of KEPT_ASSETS) expect(existsSync(join(ROOT, path)), path).toBe(true)
  })

  it('has no reference to the deleted files in src/ or index.html', () => {
    const names = ['hero.png', 'react.svg', 'vite.svg']
    const files = [...sourceFiles(SRC).filter((f) => !f.endsWith('starter-content.test.ts')), join(ROOT, 'index.html')]
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      for (const name of names) expect(text.includes(name), `${relative(ROOT, file)} mentions ${name}`).toBe(false)
    }
  })

  it('has the exact title "Ghost Key" in index.html', () => {
    const titles = [...read('index.html').matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1])
    expect(titles).toEqual(['Ghost Key'])
  })

  it('keeps no starter text in App.tsx, App.css, or index.css', () => {
    for (const path of ['src/App.tsx', 'src/App.css', 'src/index.css']) {
      const text = read(path)
      for (const starter of STARTER_TEXTS) expect(text.includes(starter), `${path}: ${starter}`).toBe(false)
    }
  })

  it('renders the App with no starter text and no click counter', () => {
    const clock = createFakeClock()
    const { container } = render(
      createElement(App, {
        clock,
        storage: createFakeStorage({}),
        matchMedia: createFakeMatchMedia(false).matchMedia,
      }),
    )
    const text = container.textContent ?? ''
    for (const starter of STARTER_TEXTS) expect(text.includes(starter), starter).toBe(false)
    expect(container.querySelector('.counter')).toBeNull()
    expect(/count is\s*\d/i.test(text)).toBe(false)
  })
})
