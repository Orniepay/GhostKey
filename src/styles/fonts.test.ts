import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Validates: Requirement 20.6
// The font ships inside the project, so the app works offline and makes no font request.

const globalCss = readFileSync('src/styles/global.css', 'utf8');
const indexHtml = readFileSync('index.html', 'utf8');

describe('fonts', () => {
  it('loads DM Sans from a file inside the project', () => {
    expect(globalCss).toMatch(/@font-face\s*\{[^}]*font-family:\s*'DM Sans'/);
    const url = /src:\s*url\('([^']+)'\)/.exec(globalCss)?.[1];
    expect(url).toBe('../assets/fonts/dm-sans-latin.woff');
    expect(existsSync('src/assets/fonts/dm-sans-latin.woff')).toBe(true);
    expect(existsSync('src/assets/fonts/OFL.txt')).toBe(true);
  });

  it('asks no font service on the internet for fonts', () => {
    for (const text of [globalCss, indexHtml]) {
      expect(text).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit/);
    }
  });
});
