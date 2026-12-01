import type { SwitchId, SwitchMode } from '../core/morse/switch-input';

export type KeyMappingResult =
  | { readonly kind: 'press-start' | 'press-end'; readonly switchId: SwitchId }
  | { readonly kind: 'none' };

const NONE: KeyMappingResult = { kind: 'none' };

const FLUSH_ORDER: readonly SwitchId[] = ['main', 'dot', 'dash', 'next'];

/**
 * The key that works each switch, as a `KeyboardEvent.key` value. This is the one place keys are chosen.
 * F and J sit far apart and have the bumps you can feel. Space is the biggest key, so it is the
 * one switch in 1-switch mode and ends the letter in 3-switch mode.
 */
export const SWITCH_KEYS: Readonly<Record<SwitchId, string>> = {
  main: ' ',
  dot: 'f',
  dash: 'j',
  next: ' ',
};

/** How each switch's key is written on screen and in accessible names. */
export const SWITCH_KEY_LABELS: Readonly<Record<SwitchId, string>> = {
  main: 'Space',
  dot: 'F',
  dash: 'J',
  next: 'Space',
};

/** Which switch a key controls in a mode, or null if the mode does not map it. */
function switchForKey(mode: SwitchMode, key: string): SwitchId | null {
  if (mode === 'one-switch') {
    return key === SWITCH_KEYS.main ? 'main' : null;
  }
  if (key === SWITCH_KEYS.next) {
    return mode === 'three-switch' ? 'next' : null;
  }
  switch (key.toLowerCase()) {
    case SWITCH_KEYS.dot:
      return 'dot';
    case SWITCH_KEYS.dash:
      return 'dash';
    default:
      return null;
  }
}

/**
 * Decides which core switch event, if any, a keyboard event produces.
 * Pure: the caller supplies whether the switch is already held.
 */
export function mapKeyToSwitch(
  mode: SwitchMode,
  key: string,
  isDown: boolean,
  alreadyHeld: boolean,
  hasBlockingModifier: boolean,
): KeyMappingResult {
  if (hasBlockingModifier) return NONE;
  const switchId = switchForKey(mode, key);
  if (switchId === null) return NONE;
  if (isDown) {
    // A held switch never starts twice, so a repeat of a held key is ignored.
    // A repeat for a switch that is not held (missed press) still starts it.
    if (alreadyHeld) return NONE;
    return { kind: 'press-start', switchId };
  }
  if (!alreadyHeld) return NONE;
  return { kind: 'press-end', switchId };
}

/** Held switches in the fixed release order: main, dot, dash, next. */
export function flushHeldSwitches(held: ReadonlySet<SwitchId>): readonly SwitchId[] {
  return FLUSH_ORDER.filter((id) => held.has(id));
}
