import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DecodeResult } from '../core/morse';
import { decodeResultList, pendingPattern } from '../test-support/main-screen-arbitraries';
import { accessibleTapeText, buildTapeModel, tapeCaption } from './telegraph-tape-model';

const A: DecodeResult = { kind: 'character', character: 'A' };
const B: DecodeResult = { kind: 'character', character: 'B' };
const SPACE: DecodeResult = { kind: 'action', action: 'space' };
const BAD: DecodeResult = { kind: 'invalid', pattern: '......' };

describe('buildTapeModel', () => {
  it('returns empty finished and pending for empty input', () => {
    expect(buildTapeModel([], '')).toEqual({ finished: [], pending: [] });
  });

  it('builds one group from a character result', () => {
    expect(buildTapeModel([A], '')).toEqual({
      finished: [{ symbols: ['.', '-'], invalid: false }],
      pending: [],
    });
  });

  it('keeps groups in order and derives action symbols from the code table', () => {
    const model = buildTapeModel([B, A, SPACE], '');
    expect(model.finished.map((g) => g.symbols.join(''))).toEqual(['-...', '.-', '..--']);
  });

  it('puts pending symbols after the last group', () => {
    const model = buildTapeModel([A], '.-');
    expect(model.finished).toHaveLength(1);
    expect(model.pending).toEqual(['.', '-']);
  });

  it('flags invalid groups and keeps their pattern', () => {
    const model = buildTapeModel([A, BAD], '');
    expect(model.finished[0]?.invalid).toBe(false);
    expect(model.finished[1]).toEqual({ symbols: ['.', '.', '.', '.', '.', '.'], invalid: true });
  });

  it('builds the same model from an undo-reduced list as from a fresh list', () => {
    const full = [A, B, BAD];
    const reduced = full.slice(0, 2);
    expect(buildTapeModel(reduced, '.')).toEqual(buildTapeModel([A, B], '.'));
  });
});

describe('accessibleTapeText', () => {
  it('is empty for no results', () => {
    expect(accessibleTapeText([])).toBe('');
  });

  it('lists letters in order', () => {
    expect(accessibleTapeText([A, B])).toBe('A, B');
  });

  it('names actions and punctuation without raw glyphs', () => {
    const text = accessibleTapeText([
      { kind: 'action', action: 'undo' },
      { kind: 'action', action: 'sos' },
      { kind: 'character', character: '.' },
      SPACE,
    ]);
    expect(text).toBe('undo, SOS, period, space');
    expect(text).not.toMatch(/[.-]/);
  });

  it('uses the fixed phrase for each invalid pattern', () => {
    const text = accessibleTapeText([A, BAD, BAD]);
    expect(text).toBe('A, unknown pattern entered, unknown pattern entered');
    expect(text).not.toMatch(/[.-]/);
  });
});

// Feature: main-screen, Property 13: The telegraph tape model has exactly one divider between groups and never loses a finished group except through undo
// Validates: Requirements 9.1, 9.2, 9.5, 9.6, 9.11
describe('buildTapeModel properties', () => {
  const pendingSymbols = (p: string): string[] => [...p].filter((c) => c === '.' || c === '-');

  it('has one group per result in order, flags invalid exactly, and keeps pending after the last group', () => {
    fc.assert(
      fc.property(decodeResultList, pendingPattern, (results, pending) => {
        const model = buildTapeModel(results, pending);
        expect(model.finished).toHaveLength(results.length);
        // One divider between each adjacent pair, none before first or after last.
        expect(Math.max(0, model.finished.length - 1)).toBe(Math.max(0, results.length - 1));
        results.forEach((result, i) => {
          expect(model.finished[i]?.invalid).toBe(result.kind === 'invalid');
        });
        expect(model.pending).toEqual(pendingSymbols(pending));
      }),
      { numRuns: 200 },
    );
  });

  it('keeps every finished group when a result is added, and undo equals building from the reduced list', () => {
    fc.assert(
      fc.property(decodeResultList, pendingPattern, fc.nat(), (results, pending, cut) => {
        const full = buildTapeModel(results, pending);
        const extended = buildTapeModel([...results, ...results.slice(0, 1)], '');
        if (results.length > 0) {
          expect(extended.finished.slice(0, results.length)).toEqual(full.finished);
        }
        const keep = cut % (results.length + 1);
        const reduced = results.slice(0, keep);
        const afterUndo = buildTapeModel(reduced, pending);
        expect(afterUndo.finished).toEqual(full.finished.slice(0, keep));
        expect(afterUndo).toEqual(buildTapeModel([...reduced], pending));
      }),
      { numRuns: 200 },
    );
  });
});

// Feature: main-screen, Property 14: The tape's accessible text names every decoded letter and action, and flags every invalid pattern, without exposing symbol glyphs
// Validates: Requirements 9.9
describe('accessibleTapeText properties', () => {
  const expectedName = (result: DecodeResult): string => {
    switch (result.kind) {
      case 'invalid':
        return 'unknown pattern entered';
      case 'action':
        return { space: 'space', confirm: 'confirm', undo: 'undo', sos: 'SOS' }[result.action];
      case 'character':
        return (
          { '.': 'period', ',': 'comma', '?': 'question mark' } as Record<string, string>
        )[result.character] ?? result.character;
    }
  };

  it('names each result in order, flags each invalid pattern, and never shows dot or dash glyphs', () => {
    fc.assert(
      fc.property(decodeResultList, (results) => {
        const text = accessibleTapeText(results);
        expect(text).not.toMatch(/[.-]/);
        if (results.length === 0) {
          expect(text).toBe('');
          return;
        }
        const names = text.split(', ');
        expect(names).toHaveLength(results.length);
        results.forEach((result, i) => {
          expect(names[i]).toBe(expectedName(result));
          if (result.kind === 'invalid') {
            expect(names[i]).toBe('unknown pattern entered');
          } else {
            expect(names[i]).not.toBe('unknown pattern entered');
            expect(names[i]?.length).toBeGreaterThan(0);
          }
        });
      }),
      { numRuns: 200 },
    );
  });
});

describe('tapeCaption', () => {
  it('shows the character itself for letters, digits, and punctuation', () => {
    expect(tapeCaption(A)).toBe('A');
    expect(tapeCaption({ kind: 'character', character: '7' })).toBe('7');
    expect(tapeCaption({ kind: 'character', character: '?' })).toBe('?');
  });

  it('names actions and leaves invalid patterns without a caption', () => {
    expect(tapeCaption(SPACE)).toBe('Space');
    expect(tapeCaption({ kind: 'action', action: 'confirm' })).toBe('Confirm');
    expect(tapeCaption({ kind: 'action', action: 'sos' })).toBe('SOS');
    expect(tapeCaption(BAD)).toBe('');
  });

  // Validates: Requirement 9.8
  it('never shows a dot or dash glyph for any result', () => {
    fc.assert(
      fc.property(decodeResultList, (results) => {
        for (const result of results) {
          const caption = tapeCaption(result);
          if (result.kind === 'invalid') expect(caption).toBe('');
          else expect(caption.length).toBeGreaterThan(0);
          if (result.kind === 'action') expect(caption).not.toMatch(/^[.-]+$/);
        }
      }),
      { numRuns: 100 },
    );
  });
});
