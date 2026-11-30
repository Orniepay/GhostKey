// Pure mapping from screen events to short sentences for the screen reader
// live region. No React and no browser code. Text never contains a Morse
// pattern: dots and dashes are always spelled out as words.
import type { InputEvent, InputOutput, InputState, SpecialAction, SupportedCharacter } from '../core/morse';

export type AnnouncementEvent =
  | { readonly kind: 'press-result'; readonly result: 'dot' | 'dash' | 'ignored' }
  | { readonly kind: 'letter'; readonly character: SupportedCharacter }
  | { readonly kind: 'action'; readonly action: SpecialAction | 'speak-nothing' }
  | { readonly kind: 'invalid' }
  | {
      readonly kind:
        | 'sos-opened'
        | 'alert-on'
        | 'alert-dismissed'
        | 'sound-unavailable'
        | 'speech-error'
        | 'say-again-empty';
    };

const PUNCTUATION_NAMES: Readonly<Record<'.' | ',' | '?', string>> = {
  '.': 'Period',
  ',': 'Comma',
  '?': 'Question mark',
};

const ACTION_TEXT: Readonly<Record<SpecialAction | 'speak-nothing', string>> = {
  space: 'Space',
  undo: 'Undo',
  confirm: 'Message spoken',
  'speak-nothing': 'Nothing to speak',
  sos: 'SOS prompt shown',
};

function characterText(character: SupportedCharacter): string {
  if (character === '.' || character === ',' || character === '?') {
    return PUNCTUATION_NAMES[character];
  }
  return /[0-9]/.test(character) ? `Number ${character}` : `Letter ${character}`;
}

/**
 * Derives the press announcement from a core transition. Only a `press-end` of a
 * switch that was held gives an event: `dot` or `dash` when the pending pattern
 * grew by that character, `ignored` when the press was too short to count.
 * Returns `null` for every other event.
 */
export function pressAnnouncementEvent(
  before: InputState,
  event: InputEvent,
  output: InputOutput,
): AnnouncementEvent | null {
  if (event.kind !== 'press-end' || !before.heldSwitches.has(event.switchId)) {
    return null;
  }
  const pendingBefore = before.pendingPattern;
  const after = output.state.pendingPattern;
  if (after.length === pendingBefore.length + 1 && after.startsWith(pendingBefore)) {
    return { kind: 'press-result', result: after.endsWith('-') ? 'dash' : 'dot' };
  }
  return { kind: 'press-result', result: 'ignored' };
}

/** Returns the fixed, short sentence to announce for an event. */
export function announcementText(event: AnnouncementEvent): string {
  switch (event.kind) {
    case 'press-result':
      return event.result === 'ignored' ? 'press too short, ignored' : event.result;
    case 'letter':
      return characterText(event.character);
    case 'action':
      return ACTION_TEXT[event.action];
    case 'invalid':
      return 'Not a letter';
    case 'sos-opened':
      return 'Send SOS alert? Press any switch to send, or undo to cancel';
    case 'alert-on':
      return 'Alert on';
    case 'alert-dismissed':
      return 'Alert dismissed';
    case 'sound-unavailable':
      return 'Sound is not available';
    case 'speech-error':
      return 'Speech error, the message is kept';
    case 'say-again-empty':
      return 'Nothing to say again';
  }
}
