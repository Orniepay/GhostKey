import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTokens } from '../test-support/contrast-ratio';

const tokens = readTokens(readFileSync(new URL('./tokens.css', import.meta.url), 'utf8'));

describe('tokens.css', () => {
  it('defines every Halloween token in Calm mode too', () => {
    for (const name of Object.keys(tokens.halloween)) {
      expect(tokens.calm[name], name).toBeDefined();
    }
  });

  it('defines the Visual direction (v2) palette for Halloween mode', () => {
    const halloween = tokens.halloween;
    expect(halloween['--bg']).toBe('#07060B');
    expect(halloween['--bg-raised']).toBe('#0E0B16');
    expect(halloween['--surface']).toBe('rgba(17, 13, 28, 0.55)');
    expect(halloween['--border']).toBe('rgba(255, 255, 255, 0.08)');
    expect(halloween['--highlight']).toBe('rgba(255, 255, 255, 0.12)');
    expect(halloween['--text']).toBe('#EEEAF7');
    expect(halloween['--text-muted']).toBe('#9C94B3');
    expect(halloween['--pumpkin']).toBe('#FFA53A');
    expect(halloween['--pumpkin-deep']).toBe('#F27A1A');
    expect(halloween['--ghost-lilac']).toBe('#B9A4FF');
    expect(halloween['--ghost-white']).toBe('#F6F3FF');
    expect(halloween['--ghost-glow']).toBe('#CDB2EC');
    expect(halloween['--ghost-glow-soft']).toBe('rgba(205, 178, 236, 0.32)');
    expect(halloween['--sos']).toBe('#FF5A5F');
    expect(halloween['--gradient-accent']).toContain('linear-gradient');
  });

  it('keeps Calm mode as a separate warm paper set with no blur', () => {
    expect(tokens.calm['--bg']).toBe('#F4EFE6');
    expect(tokens.calm['--text']).toBe('#2B2433');
    expect(tokens.calm['--accent']).toBe('#1F5F5B');
    expect(tokens.calm['--glass-blur']).toBe('0px');
    expect(tokens.calm['--shadow-card']).toBe('none');
  });
});
