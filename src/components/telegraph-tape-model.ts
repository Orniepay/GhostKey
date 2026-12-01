import { SPECIAL_CODE_TABLE, encodeCharacter } from '../core/morse';
import type { DecodeResult, SpecialAction } from '../core/morse';

export type TapeSymbol = '.' | '-';

export interface TapeGroup {
  readonly symbols: readonly TapeSymbol[];
  readonly invalid: boolean;
}

export interface TapeModel {
  readonly finished: readonly TapeGroup[];
  readonly pending: readonly TapeSymbol[];
}

/** The text read out for every invalid pattern. */
export const UNKNOWN_PATTERN_PHRASE = 'unknown pattern entered';

const ACTION_NAMES: Readonly<Record<SpecialAction, string>> = {
  space: 'space',
  confirm: 'confirm',
  undo: 'undo',
  sos: 'SOS',
};

const PUNCTUATION_NAMES: Readonly<Record<string, string>> = {
  '.': 'period',
  ',': 'comma',
  '?': 'question mark',
};

function toSymbols(text: string): TapeSymbol[] {
  const symbols: TapeSymbol[] = [];
  for (const char of text) {
    if (char === '.' || char === '-') {
      symbols.push(char);
    }
  }
  return symbols;
}

function patternOf(result: DecodeResult): string {
  switch (result.kind) {
    case 'character': {
      const encoded = encodeCharacter(result.character);
      return encoded.kind === 'found' ? encoded.pattern : '';
    }
    case 'action':
      return SPECIAL_CODE_TABLE.get(result.action) ?? '';
    case 'invalid':
      return result.pattern;
  }
}

/** Builds the tape: one group per finished result, then the pending symbols. */
export function buildTapeModel(
  finishedResults: readonly DecodeResult[],
  pendingPattern: string,
): TapeModel {
  return {
    finished: finishedResults.map((result) => ({
      symbols: toSymbols(patternOf(result)),
      invalid: result.kind === 'invalid',
    })),
    pending: toSymbols(pendingPattern),
  };
}

function nameOf(result: DecodeResult): string {
  switch (result.kind) {
    case 'character':
      return PUNCTUATION_NAMES[result.character] ?? result.character;
    case 'action':
      return ACTION_NAMES[result.action];
    case 'invalid':
      return UNKNOWN_PATTERN_PHRASE;
  }
}

/** Screen reader text: letters and action names in order, no dot or dash glyphs. */
export function accessibleTapeText(finishedResults: readonly DecodeResult[]): string {
  return finishedResults.map(nameOf).join(', ');
}

const CAPTION_ACTION_NAMES: Readonly<Record<SpecialAction, string>> = {
  space: 'Space',
  confirm: 'Confirm',
  undo: 'Undo',
  sos: 'SOS',
};

/**
 * Short visible caption shown above a finished group: the letter, digit, or punctuation mark,
 * or the action name. Invalid patterns get no caption (they show the Unknown label instead).
 */
export function tapeCaption(result: DecodeResult): string {
  switch (result.kind) {
    case 'character':
      return result.character;
    case 'action':
      return CAPTION_ACTION_NAMES[result.action];
    case 'invalid':
      return '';
  }
}
