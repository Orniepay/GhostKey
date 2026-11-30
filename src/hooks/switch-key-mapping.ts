import type { SwitchId, SwitchMode } from '../core/morse/switch-input';

export type KeyMappingResult =
  | { readonly kind: 'press-start' | 'press-end'; readonly switchId: SwitchId }
  | { readonly kind: 'none' };

const NONE: KeyMappingResult = { kind: 'none' };

const FLUSH_ORDER: readonly SwitchId[] = ['main', 'dot', 'dash', 'next'];

/** Which switch a key controls in a mode, or null if the mode does not map it. */
function switchForKey(mode: SwitchMode, key: string): SwitchId | null {
  if (mode === 'one-switch') {
    return key === ' ' ? 'main' : null;
  }
  switch (key.toLowerCase()) {
    case 'j':
      return 'dot';
    case 'k':
      return 'dash';
    case 'l':
      return mode === 'three-switch' ? 'next' : null;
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
