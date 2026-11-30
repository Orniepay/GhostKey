import type { MatchEntry, SpecialAction } from '../core/morse';

const ACTION_NAMES: Readonly<Record<SpecialAction, string>> = {
  space: 'Space',
  confirm: 'Confirm',
  undo: 'Undo',
  sos: 'SOS',
};

// Punctuation is named so screen readers do not read a bare symbol.
const PUNCTUATION_NAMES: Readonly<Record<string, string>> = {
  '.': 'Period',
  ',': 'Comma',
  '?': 'Question mark',
};

/** Spells a pattern in words: ". -" or ".-" becomes "dot dash". Other characters are ignored. */
export function codeInWords(pattern: string): string {
  const words: string[] = [];
  for (const symbol of pattern) {
    if (symbol === '.') words.push('dot');
    else if (symbol === '-') words.push('dash');
  }
  return words.join(' ');
}

function entryName(entry: MatchEntry): string {
  if (entry.kind === 'action') return ACTION_NAMES[entry.action];
  return PUNCTUATION_NAMES[entry.character] ?? entry.character;
}

/** Accessible label for a chart entry, for example "A, dot dash". */
export function entryAccessibleLabel(entry: MatchEntry): string {
  return `${entryName(entry)}, ${codeInWords(entry.pattern)}`;
}
