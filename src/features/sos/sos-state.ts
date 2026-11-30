// Pure reducer for the SOS prompt and the lantern alert (Requirements 13 and 14).
// No React and no browser code. There is no timer: nothing here closes on its own.
import type { DecodeResult } from '../../core/morse';

export type UiMode = 'normal' | 'sos-prompt' | 'lantern-alert';

export type SosEvent =
  /** The SOS code decoded as a finished letter. */
  | { readonly kind: 'sos-code' }
  /** A counted press ended and added a dot to the pending pattern. */
  | { readonly kind: 'dot-counted' }
  /** A counted press ended and added a dash to the pending pattern. */
  | { readonly kind: 'dash-counted' }
  /** A finished letter decoded to this result. */
  | { readonly kind: 'decoded'; readonly result: DecodeResult }
  /** The "Send alert" button. */
  | { readonly kind: 'send-button' }
  /** The "Cancel" button. */
  | { readonly kind: 'cancel-button' }
  /** The "Dismiss SOS alert" button. */
  | { readonly kind: 'dismiss-button' };

export interface SosOutput {
  readonly uiMode: UiMode;
  /** True only in 'normal' mode: the message may change. False while the prompt or alert is shown. */
  readonly messageMayChange: boolean;
}

function output(uiMode: UiMode): SosOutput {
  return { uiMode, messageMayChange: uiMode === 'normal' };
}

function isUndo(result: DecodeResult): boolean {
  return result.kind === 'action' && result.action === 'undo';
}

/**
 * Returns the next UI mode for an event.
 * - normal: only the SOS code opens the prompt; everything else is left to the caller.
 * - sos-prompt: a counted dot or "Send alert" opens the alert; the undo code or "Cancel"
 *   closes the prompt; every other input keeps the prompt open.
 * - lantern-alert: only the dismiss button or the undo code closes it. A second SOS
 *   code never starts a second alert.
 */
export function sosTransition(uiMode: UiMode, event: SosEvent): SosOutput {
  switch (uiMode) {
    case 'normal':
      return output(event.kind === 'sos-code' ? 'sos-prompt' : 'normal');
    case 'sos-prompt':
      if (event.kind === 'dot-counted' || event.kind === 'send-button') {
        return output('lantern-alert');
      }
      if (event.kind === 'cancel-button' || (event.kind === 'decoded' && isUndo(event.result))) {
        return output('normal');
      }
      return output('sos-prompt');
    case 'lantern-alert':
      if (event.kind === 'dismiss-button' || (event.kind === 'decoded' && isUndo(event.result))) {
        return output('normal');
      }
      return output('lantern-alert');
  }
}
