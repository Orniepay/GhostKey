import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readTokens } from '../test-support/contrast-ratio';

// Visual direction v2: the contrast-ratio rules no longer apply (see .kiro/steering/accessibility.md).
// What is still checked: every color token the app uses exists, in the right mode.

const tokens = readTokens(readFileSync(new URL('./tokens.css', import.meta.url), 'utf8'));

const SRC_ROOT = fileURLToPath(new URL('..', import.meta.url));
const TOKENS_FILE = join(SRC_ROOT, 'styles', 'tokens.css');

function listFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(full));
    else if (/\.(css|tsx?)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) files.push(full);
  }
  return files;
}

/** Drops comments, so a token named only in a comment is not counted as used. */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
}

const sources = listFiles(SRC_ROOT)
  .filter((file) => file !== TOKENS_FILE)
  .map((file) => ({ file: relative(SRC_ROOT, file), text: withoutComments(readFileSync(file, 'utf8')) }));

/** Custom properties declared outside tokens.css: layout and motion values, and values set at run time. */
const declaredElsewhere = new Set<string>();
for (const { text } of sources) {
  for (const m of text.matchAll(/(--[\w-]+)\s*:/g)) declaredElsewhere.add(m[1]);
  for (const m of text.matchAll(/['"](--[\w-]+)['"]\s*[:,]/g)) declaredElsewhere.add(m[1]);
}

/** Every var(--name) used outside tokens.css, with the first file that uses it. */
const used = new Map<string, string>();
for (const { file, text } of sources) {
  for (const m of text.matchAll(/var\(\s*(--[\w-]+)/g)) {
    if (!used.has(m[1])) used.set(m[1], file);
  }
}

const colorTokensUsed = [...used.keys()].filter((name) => !declaredElsewhere.has(name)).sort();

describe('tokens.css', () => {
  it('parses both modes', () => {
    expect(Object.keys(tokens.halloween).length).toBeGreaterThan(10);
    expect(Object.keys(tokens.calm).length).toBeGreaterThan(10);
  });

  it('finds the color tokens the app uses', () => {
    for (const name of ['--bg', '--panel', '--text', '--glow', '--border', '--focus']) {
      expect(colorTokensUsed).toContain(name);
    }
  });

  // Feature: main-screen, Property 25: Every color token the app uses is defined in the Tokens_File
  // Validates: Requirements 16.8, 16.9
  it('Property 25: every color token the app uses is defined in tokens.css', () => {
    fc.assert(
      fc.property(fc.constantFrom(...colorTokensUsed), (name) => {
        const defined = name in tokens.halloween || name in tokens.calm;
        expect(defined, `${name} is used in ${used.get(name)} but not defined in tokens.css`).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it('Calm mode only overrides tokens that Halloween mode defines, plus its own accent pair', () => {
    const calmOnly = Object.keys(tokens.calm).filter((name) => !(name in tokens.halloween));
    expect(calmOnly.sort()).toEqual(['--accent', '--on-accent']);
  });
});
