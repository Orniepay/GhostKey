import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { contrastRatio, parseHexColor, readTokens, relativeLuminance } from './contrast-ratio';

describe('parseHexColor', () => {
  it('parses 6 and 3 digit colors', () => {
    expect(parseHexColor('#FFB547')).toEqual({ r: 255, g: 181, b: 71 });
    expect(parseHexColor('#fa0')).toEqual({ r: 255, g: 170, b: 0 });
  });

  it('rejects bad input without crashing', () => {
    for (const bad of ['', 'red', '#12', '#12345', '#GGGGGG', 'var(--x)', '123456']) {
      expect(() => parseHexColor(bad)).toThrow(RangeError);
    }
    expect(() => parseHexColor(undefined as unknown as string)).toThrow(RangeError);
  });
});

describe('relativeLuminance', () => {
  it('is 0 for black and 1 for white', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 10);
  });

  it('rejects out of range channels', () => {
    expect(() => relativeLuminance({ r: 300, g: 0, b: 0 })).toThrow(RangeError);
    expect(() => relativeLuminance({ r: NaN, g: 0, b: 0 })).toThrow(RangeError);
  });
});

describe('contrastRatio', () => {
  it('is 21:1 for black on white', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });

  it('is 1:1 for identical colors', () => {
    expect(contrastRatio('#C2610A', '#C2610A')).toBe(1);
  });

  it('is symmetric', () => {
    expect(contrastRatio('#F3EDE4', '#1E1830')).toBe(contrastRatio('#1E1830', '#F3EDE4'));
  });

  it('rejects bad input', () => {
    expect(() => contrastRatio('nope', '#FFFFFF')).toThrow(RangeError);
    expect(() => contrastRatio('#000000', '')).toThrow(RangeError);
  });
});

describe('readTokens', () => {
  it('parses both modes and resolves var() references in calm mode', () => {
    const css = `
      /* comment { --fake: #000000; } */
      :root, :root[data-theme="halloween"] { --text: #F3EDE4; --glow: #FFB547; }
      :root[data-theme="calm"] { --text: #2B2433; --accent: #1F5F5B; --ghost: var(--text); --glow: var(--ghost); }
    `;
    const tokens = readTokens(css);
    expect(tokens.halloween).toEqual({ '--text': '#F3EDE4', '--glow': '#FFB547' });
    expect(tokens.calm['--ghost']).toBe('#2B2433');
    expect(tokens.calm['--glow']).toBe('#2B2433');
  });

  it('throws on unknown and circular references', () => {
    expect(() => readTokens(':root[data-theme="calm"] { --a: var(--missing); }')).toThrow(/Unknown token/);
    expect(() => readTokens(':root[data-theme="calm"] { --a: var(--b); --b: var(--a); }')).toThrow(/Circular/);
  });

  it('returns empty maps for empty input', () => {
    expect(readTokens('')).toEqual({ halloween: {}, calm: {} });
  });
});

describe('design-system.md examples (real tokens.css)', () => {
  const tokens = readTokens(readFileSync('src/styles/tokens.css', 'utf8'));

  it('Halloween --text on --bg is about 14.7:1', () => {
    const ratio = contrastRatio(tokens.halloween['--text'], tokens.halloween['--bg']);
    expect(ratio).toBeGreaterThan(14.6);
    expect(ratio).toBeLessThan(14.8);
  });

  it('Calm --text on --bg is about 13.1:1', () => {
    const ratio = contrastRatio(tokens.calm['--text'], tokens.calm['--bg']);
    expect(ratio).toBeGreaterThan(13.0);
    expect(ratio).toBeLessThan(13.2);
  });
});
