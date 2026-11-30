import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { contrastRatio, readTokens } from '../test-support/contrast-ratio';
import type { TokenMode } from '../test-support/contrast-ratio';

interface Pair {
  readonly mode: TokenMode;
  readonly foreground: string;
  readonly background: string;
  readonly minimum: number;
}

const tokens = readTokens(readFileSync(new URL('./tokens.css', import.meta.url), 'utf8'));

function text(mode: TokenMode, foreground: string, background: string): Pair {
  return { mode, foreground, background, minimum: 4.5 };
}
function graphic(mode: TokenMode, foreground: string, background: string): Pair {
  return { mode, foreground, background, minimum: 3 };
}

const PAIRS: readonly Pair[] = [
  // Halloween: text (4.5:1)
  text('halloween', '--text', '--bg'),
  text('halloween', '--text', '--panel'),
  text('halloween', '--text-muted', '--bg'),
  text('halloween', '--text-muted', '--panel'),
  text('halloween', '--text-faded', '--panel'),
  text('halloween', '--on-glow', '--glow'),
  // Halloween: large text, icons, borders, focus (3:1)
  graphic('halloween', '--pumpkin', '--panel'),
  graphic('halloween', '--ghost', '--panel'),
  graphic('halloween', '--glow', '--bg'),
  graphic('halloween', '--glow', '--panel'),
  graphic('halloween', '--border', '--panel'),
  graphic('halloween', '--focus', '--bg'),
  graphic('halloween', '--focus', '--panel'),
  // Calm: text (4.5:1)
  text('calm', '--text', '--bg'),
  text('calm', '--text', '--panel'),
  text('calm', '--text-muted', '--bg'),
  text('calm', '--text-muted', '--panel'),
  text('calm', '--text-faded', '--bg'),
  text('calm', '--text-faded', '--panel'),
  text('calm', '--accent', '--bg'),
  text('calm', '--on-accent', '--accent'),
  text('calm', '--on-glow', '--glow'),
  // Calm: large text, icons, borders, focus (3:1)
  graphic('calm', '--pumpkin', '--panel'),
  graphic('calm', '--ghost', '--panel'),
  graphic('calm', '--border', '--panel'),
  graphic('calm', '--focus', '--bg'),
  graphic('calm', '--focus', '--panel'),
];

describe('tokens.css contrast', () => {
  it('defines every token used by the pair list in both modes', () => {
    for (const pair of PAIRS) {
      expect(tokens[pair.mode][pair.foreground], `${pair.mode} ${pair.foreground}`).toBeDefined();
      expect(tokens[pair.mode][pair.background], `${pair.mode} ${pair.background}`).toBeDefined();
    }
  });

  // Feature: main-screen, Property 25: Every defined Tokens_File pair meets its required contrast ratio
  // Validates: Requirements 16.9, 10.8, 11.1, 13.12, 14.2, 14.3, 14.11
  it('Property 25: every listed pair meets its required contrast ratio', () => {
    fc.assert(
      fc.property(fc.constantFrom(...PAIRS), (pair) => {
        const map = tokens[pair.mode];
        const ratio = contrastRatio(map[pair.foreground], map[pair.background]);
        expect(
          ratio,
          `${pair.mode}: ${pair.foreground} on ${pair.background} is ${ratio.toFixed(2)}:1, needs ${pair.minimum}:1`,
        ).toBeGreaterThanOrEqual(pair.minimum);
      }),
      { numRuns: 200 },
    );
  });
});
