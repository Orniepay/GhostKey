import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { matchingCharacters } from '../core/morse';
import { codeInWords, entryAccessibleLabel } from './morse-chart-labels';

describe('codeInWords', () => {
  it('spells dots and dashes', () => {
    expect(codeInWords('.-')).toBe('dot dash');
    expect(codeInWords('. -')).toBe('dot dash');
    expect(codeInWords('...---...')).toBe('dot dot dot dash dash dash dot dot dot');
  });

  it('returns an empty string for an empty pattern', () => {
    expect(codeInWords('')).toBe('');
  });
});

describe('entryAccessibleLabel', () => {
  const all = matchingCharacters('');

  it('labels letters', () => {
    const a = all.find((e) => e.kind === 'character' && e.character === 'A');
    expect(a && entryAccessibleLabel(a)).toBe('A, dot dash');
  });

  it('names the four actions exactly', () => {
    const labels = all.filter((e) => e.kind === 'action').map(entryAccessibleLabel);
    expect(labels).toEqual([
      'Space, dot dot dash dash',
      'Confirm, dot dash dot dash',
      'Undo, dash dash dash dash',
      'SOS, dot dot dot dash dash dash dot dot dot',
    ]);
  });

  it('gives all 43 entries a non-empty, unique label', () => {
    const labels = all.map(entryAccessibleLabel);
    expect(labels).toHaveLength(43);
    expect(labels.every((l) => l.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(43);
  });
});

describe('chart label properties', () => {
  const all = matchingCharacters('');
  const actionNames = { space: 'Space', confirm: 'Confirm', undo: 'Undo', sos: 'SOS' } as const;

  // Feature: main-screen, Property 16: Every chart entry's accessible label names the entry and spells its code in words
  // Validates: Requirement 10.9
  it('Property 16: label names the entry and spells its code in words', () => {
    fc.assert(
      fc.property(fc.constantFrom(...all), (entry) => {
        const label = entryAccessibleLabel(entry);
        const sep = label.indexOf(', ');
        expect(sep).toBeGreaterThan(0);
        const name = label.slice(0, sep);
        const words = label.slice(sep + 2);

        if (entry.kind === 'action') {
          expect(name).toBe(actionNames[entry.action]);
        } else {
          expect(name.length).toBeGreaterThan(0);
          if (/^[A-Z0-9]$/.test(entry.character)) expect(name).toBe(entry.character);
        }

        const expected = [...entry.pattern]
          .filter((s) => s === '.' || s === '-')
          .map((s) => (s === '.' ? 'dot' : 'dash'));
        expect(expected.length).toBeGreaterThan(0);
        expect(words).toBe(expected.join(' '));
        expect(words.split(' ').every((w) => w === 'dot' || w === 'dash')).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});