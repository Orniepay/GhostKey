/**
 * WCAG 2.2 contrast helper and a small parser for `src/styles/tokens.css`.
 * Pure TypeScript. Used by tests only.
 */

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export type TokenMode = 'halloween' | 'calm';
export type TokenMap = Record<string, string>;
export type ModeTokens = Record<TokenMode, TokenMap>;

const HEX_PATTERN = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Parses `#RGB` or `#RRGGBB` into 0-255 channels. Throws a RangeError on anything else. */
export function parseHexColor(hex: string): Rgb {
  if (typeof hex !== 'string') {
    throw new RangeError('Color must be a string');
  }
  const match = HEX_PATTERN.exec(hex.trim());
  if (match === null) {
    throw new RangeError(`Invalid hex color: ${JSON.stringify(hex)}`);
  }
  let digits = match[1];
  if (digits.length === 3) {
    digits = digits
      .split('')
      .map((d) => d + d)
      .join('');
  }
  return {
    r: parseInt(digits.slice(0, 2), 16),
    g: parseInt(digits.slice(2, 4), 16),
    b: parseInt(digits.slice(4, 6), 16),
  };
}

function linearChannel(value: number): number {
  const s = value / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance, 0 (black) to 1 (white). Accepts a hex string or channels. */
export function relativeLuminance(color: string | Rgb): number {
  const { r, g, b } = typeof color === 'string' ? parseHexColor(color) : color;
  for (const c of [r, g, b]) {
    if (!Number.isFinite(c) || c < 0 || c > 255) {
      throw new RangeError('Color channels must be numbers from 0 to 255');
    }
  }
  return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
}

/** WCAG contrast ratio from 1 to 21. The order of the two colors does not matter. */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

const VAR_PATTERN = /^var\(\s*(--[\w-]+)\s*\)$/;

function resolveToken(name: string, raw: TokenMap, seen: readonly string[]): string {
  if (seen.includes(name)) {
    throw new Error(`Circular token reference: ${[...seen, name].join(' -> ')}`);
  }
  const value = raw[name];
  if (value === undefined) {
    throw new Error(`Unknown token: ${name}`);
  }
  const ref = VAR_PATTERN.exec(value);
  return ref === null ? value : resolveToken(ref[1], raw, [...seen, name]);
}

/**
 * Parses tokens.css into one map per mode, with `var(--x)` references resolved
 * inside the same mode. Keys include the leading `--`. Throws on unknown or
 * circular references.
 */
export function readTokens(css: string): ModeTokens {
  const raw: Record<TokenMode, TokenMap> = { halloween: {}, calm: {} };
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blockPattern = /([^{}]+)\{([^{}]*)\}/g;

  for (const block of withoutComments.matchAll(blockPattern)) {
    const selector = block[1];
    const mode: TokenMode = /data-theme\s*=\s*["']?calm["']?/.test(selector) ? 'calm' : 'halloween';
    for (const declaration of block[2].split(';')) {
      const colon = declaration.indexOf(':');
      if (colon === -1) continue;
      const name = declaration.slice(0, colon).trim();
      const value = declaration.slice(colon + 1).trim();
      if (name.startsWith('--') && value !== '') {
        raw[mode][name] = value;
      }
    }
  }

  const result: ModeTokens = { halloween: {}, calm: {} };
  for (const mode of ['halloween', 'calm'] as const) {
    for (const name of Object.keys(raw[mode])) {
      result[mode][name] = resolveToken(name, raw[mode], []);
    }
  }
  return result;
}
